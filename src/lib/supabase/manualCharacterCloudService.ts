import type { Json } from '@/types/database.generated';

import {
  CHARACTER_CLOUD_SCHEMA_VERSION,
  type CharacterCloudRow,
  type CharacterRestorePlan,
  type RestoreMode,
  decodeCharacterCloudRow,
  copyJsonForRecovery,
  encodeCharacterCloudPayload,
  fingerprintCharacterPayload,
  planCharacterRestore,
} from './characterCloudCodec';
import type {
  CharacterCloudLink,
  CharacterCloudLinkRepository,
} from './characterCloudLinks';

export interface CharacterCloudAccount {
  id: string;
  email?: string;
}

export interface CharacterBackupConfirmation {
  guestSelected: boolean;
  confirmedTargetAccountId: string;
}

export interface ManualCharacterBackupRunOptions {
  originPlayerBackupRunId: string;
}

export class ManualCharacterCloudRejectedError extends Error {
  override readonly name = 'ManualCharacterCloudRejectedError';

  constructor(
    readonly status: 'conflict' | 'tombstoned',
    readonly row: CharacterCloudRow | null
  ) {
    super(`Cloud backup was not accepted: ${status}`);
  }
}

export interface PutCharacterRequest {
  mutationId: string;
  cloudId: string;
  legacyId: string;
  name: string;
  payload: Json;
  schemaVersion: number;
  clientRevision: number;
  expectedServerVersion: number;
}

export interface CharacterMutationRequest {
  mutationId: string;
  cloudId: string;
  expectedServerVersion: number;
}

export interface CharacterMutationResult {
  status: 'success' | 'conflict' | 'tombstoned';
  characterId: string;
  serverVersion: number;
}

export interface CharacterCloudGateway {
  put(request: PutCharacterRequest): Promise<CharacterMutationResult>;
  fetch(cloudId: string): Promise<CharacterCloudRow | null>;
  list(): Promise<CharacterCloudRow[]>;
  archive(request: CharacterMutationRequest): Promise<CharacterMutationResult>;
  restore(request: CharacterMutationRequest): Promise<CharacterMutationResult>;
}

export interface VerifiedCharacterBackup {
  status: 'verified';
  row: CharacterCloudRow;
  fingerprint: string;
}

export interface CharacterRecoveryDownload {
  format: 'rollkeeper-character-cloud-recovery';
  formatVersion: 1;
  downloadedAt: string;
  cloud: {
    id: string;
    legacyId: string;
    schemaVersion: number;
    serverVersion: number;
    deletedAt: string | null;
  };
  payload: Json;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

function characterRevision(character: unknown): number {
  const value = asRecord(character);
  const state = asRecord(value.characterData ?? value);
  return typeof state.revision === 'number' && state.revision >= 0
    ? state.revision
    : 0;
}

function characterName(character: unknown): string {
  const value = asRecord(character);
  return typeof value.name === 'string' && value.name.trim()
    ? value.name.trim()
    : 'Unnamed Character';
}

function characterId(character: unknown): string {
  const value = asRecord(character);
  if (typeof value.id !== 'string' || !value.id) {
    throw new Error('Character ID is required for cloud backup');
  }
  return value.id;
}

export class ManualCharacterCloudService {
  constructor(
    private readonly gateway: CharacterCloudGateway,
    private readonly links: CharacterCloudLinkRepository,
    private readonly generateCloudId: () => string = () => crypto.randomUUID(),
    private readonly generateMutationId: () => string = () =>
      crypto.randomUUID()
  ) {}

  async backup(
    character: unknown,
    account: CharacterCloudAccount,
    confirmation: CharacterBackupConfirmation,
    options?: ManualCharacterBackupRunOptions
  ): Promise<VerifiedCharacterBackup> {
    if (!confirmation.guestSelected) {
      throw new Error('Select this guest character explicitly before upload');
    }
    if (confirmation.confirmedTargetAccountId !== account.id) {
      throw new Error('Confirm the signed-in target account before upload');
    }

    const legacyId = characterId(character);
    const payload = encodeCharacterCloudPayload(character);
    const fingerprint = await fingerprintCharacterPayload(payload);
    let restorePoint =
      options === undefined ? null : this.links.get(account.id, legacyId);
    if (options !== undefined && restorePoint?.pendingMutation) {
      // Response loss keeps the pending identity: a thrown fetch propagates
      // unchanged so the same mutation is retried on the next attempt.
      const acknowledged = await this.verifyPendingAcknowledgement(
        account.id,
        legacyId,
        restorePoint
      );
      if (acknowledged) {
        restorePoint = acknowledged.link;
        if (acknowledged.link.contentFingerprint === fingerprint) {
          return { status: 'verified', row: acknowledged.row, fingerprint };
        }
      }
    }

    let link = this.links.get(account.id, legacyId);
    if (
      link &&
      !link.pendingMutation &&
      link.contentFingerprint === fingerprint
    ) {
      const existing = await this.gateway.fetch(link.cloudId);
      if (
        existing &&
        existing.deleted_at === null &&
        existing.server_version === link.serverVersion
      ) {
        const decoded = await decodeCharacterCloudRow(existing);
        if (
          decoded.status === 'supported' &&
          decoded.contentFingerprint === fingerprint
        ) {
          return { status: 'verified', row: existing, fingerprint };
        }
      }
    }
    if (link?.pendingMutation?.contentFingerprint !== fingerprint) {
      link = {
        accountId: account.id,
        legacyId,
        cloudId: link?.cloudId ?? this.generateCloudId(),
        serverVersion: link?.serverVersion ?? 0,
        contentFingerprint: link?.contentFingerprint ?? null,
        pendingMutation: {
          mutationId: this.generateMutationId(),
          contentFingerprint: fingerprint,
          ...(options === undefined
            ? {}
            : { originPlayerBackupRunId: options.originPlayerBackupRunId }),
        },
      };
      this.links.save(link);
    } else if (
      options !== undefined &&
      link.pendingMutation.originPlayerBackupRunId === undefined
    ) {
      link = {
        ...link,
        pendingMutation: {
          ...link.pendingMutation,
          originPlayerBackupRunId: options.originPlayerBackupRunId,
        },
      };
      this.links.save(link);
    }

    const pending = link.pendingMutation;
    if (!pending) throw new Error('Cloud backup mutation state is missing');
    const result = await this.gateway.put({
      mutationId: pending.mutationId,
      cloudId: link.cloudId,
      legacyId,
      name: characterName(character),
      payload,
      schemaVersion: CHARACTER_CLOUD_SCHEMA_VERSION,
      clientRevision: characterRevision(character),
      expectedServerVersion: link.serverVersion,
    });
    if (result.status !== 'success') {
      if (options !== undefined) {
        // An explicit rejection is never response loss: drop the pending
        // mutation and leave both copies exactly as they were.
        throw await this.rejectionAfterRestoringLink(
          account.id,
          legacyId,
          restorePoint,
          result.status,
          result.characterId
        );
      }
      throw new Error(`Cloud backup was not accepted: ${result.status}`);
    }

    const row = await this.gateway.fetch(result.characterId);
    if (!row)
      throw new Error('Cloud backup verification could not refetch the row');
    const decoded = await decodeCharacterCloudRow(row);
    if (decoded.status !== 'supported') {
      throw new Error(
        decoded.quarantineReason ?? 'Cloud backup could not be decoded'
      );
    }
    if (decoded.contentFingerprint !== fingerprint) {
      throw new Error('Cloud backup fingerprint verification failed');
    }

    this.links.save({
      accountId: account.id,
      legacyId,
      cloudId: row.id,
      serverVersion: row.server_version,
      contentFingerprint: fingerprint,
      pendingMutation: null,
    });
    return { status: 'verified', row, fingerprint };
  }

  private async verifyPendingAcknowledgement(
    accountId: string,
    legacyId: string,
    previous: CharacterCloudLink
  ): Promise<{ link: CharacterCloudLink; row: CharacterCloudRow } | null> {
    const pending = previous.pendingMutation;
    if (!pending) return null;
    const row = await this.gateway.fetch(previous.cloudId);
    if (!row) return null;
    if (row.legacy_client_id !== legacyId) {
      // The linked cloud id belongs to a different character: never re-put onto
      // it. The pending mutation is retained so the link stays recoverable.
      throw new Error('Cloud link identity does not match this character');
    }
    if (row.deleted_at !== null) return null;
    const decoded = await decodeCharacterCloudRow(row);
    if (
      decoded.status !== 'supported' ||
      decoded.contentFingerprint !== pending.contentFingerprint
    ) {
      return null;
    }
    const link: CharacterCloudLink = {
      accountId,
      legacyId,
      cloudId: row.id,
      serverVersion: row.server_version,
      contentFingerprint: decoded.contentFingerprint,
      pendingMutation: null,
    };
    this.links.save(link);
    return { link, row };
  }

  private async rejectionAfterRestoringLink(
    accountId: string,
    legacyId: string,
    previous: CharacterCloudLink | null,
    status: 'conflict' | 'tombstoned',
    cloudId: string
  ): Promise<ManualCharacterCloudRejectedError> {
    let row: CharacterCloudRow | null = null;
    try {
      row = await this.gateway.fetch(cloudId);
    } catch {
      row = null;
    }
    if (previous === null) {
      this.links.remove(accountId, legacyId);
    } else {
      this.links.save({ ...previous, pendingMutation: null });
    }
    return new ManualCharacterCloudRejectedError(status, row);
  }

  async verify(
    character: unknown,
    account: CharacterCloudAccount
  ): Promise<VerifiedCharacterBackup> {
    const legacyId = characterId(character);
    const link = this.links.get(account.id, legacyId);
    if (!link)
      throw new Error('This character has no cloud link for this account');
    const row = await this.gateway.fetch(link.cloudId);
    if (!row) throw new Error('Cloud copy was not found');
    const decoded = await decodeCharacterCloudRow(row);
    const localFingerprint = await fingerprintCharacterPayload(character);
    if (
      decoded.status !== 'supported' ||
      decoded.contentFingerprint !== localFingerprint
    ) {
      throw new Error('Cloud copy fingerprint does not match local data');
    }
    return { status: 'verified', row, fingerprint: localFingerprint };
  }

  async list(account: CharacterCloudAccount): Promise<CharacterCloudRow[]> {
    void account;
    return this.gateway.list();
  }

  async archive(
    cloudId: string,
    account: CharacterCloudAccount,
    expectedServerVersion: number
  ): Promise<{ serverVersion: number; deletedAt: string }> {
    const row = await this.gateway.fetch(cloudId);
    if (!row) throw new Error('Cloud copy was not found');
    const legacyId = row.legacy_client_id;
    let link = this.links.get(account.id, legacyId);
    if (link?.pendingArchive) {
      if (row.deleted_at) {
        this.links.save({
          ...link,
          cloudId,
          serverVersion: row.server_version,
          pendingArchive: null,
        });
        return {
          serverVersion: row.server_version,
          deletedAt: row.deleted_at,
        };
      }
    } else {
      link = {
        accountId: account.id,
        legacyId,
        cloudId,
        serverVersion: link?.serverVersion ?? row.server_version,
        contentFingerprint: link?.contentFingerprint ?? null,
        pendingMutation: link?.pendingMutation ?? null,
        pendingArchive: {
          mutationId: this.generateMutationId(),
          expectedServerVersion,
        },
      };
      this.links.save(link);
    }
    if (!link?.pendingArchive) {
      throw new Error('Cloud archive mutation state is missing');
    }
    const pending = link.pendingArchive;
    const result = await this.gateway.archive({
      mutationId: pending.mutationId,
      cloudId,
      expectedServerVersion: pending.expectedServerVersion,
    });
    if (result.status !== 'success') {
      throw new Error(`Cloud archive was not accepted: ${result.status}`);
    }
    const verified = await this.gateway.fetch(result.characterId);
    if (!verified?.deleted_at) {
      throw new Error('Cloud archive verification failed');
    }
    this.links.save({
      ...link,
      cloudId: verified.id,
      serverVersion: verified.server_version,
      pendingArchive: null,
    });
    return {
      serverVersion: verified.server_version,
      deletedAt: verified.deleted_at,
    };
  }

  async restoreCloudArchive(
    cloudId: string,
    account: CharacterCloudAccount,
    expectedServerVersion: number
  ): Promise<{ serverVersion: number; deletedAt: null }> {
    void account;
    const result = await this.gateway.restore({
      mutationId: this.generateMutationId(),
      cloudId,
      expectedServerVersion,
    });
    if (result.status !== 'success') {
      throw new Error(`Cloud restore was not accepted: ${result.status}`);
    }
    const row = await this.gateway.fetch(result.characterId);
    if (!row || row.deleted_at !== null) {
      throw new Error('Cloud restore verification failed');
    }
    return { serverVersion: row.server_version, deletedAt: null };
  }

  async prepareRestore(
    cloudId: string,
    account: CharacterCloudAccount,
    localCharacters: readonly unknown[],
    mode: RestoreMode
  ): Promise<{
    plan: CharacterRestorePlan;
    recovery: CharacterRecoveryDownload;
    link: CharacterCloudLink;
  }> {
    const row = await this.gateway.fetch(cloudId);
    if (!row) throw new Error('Cloud copy was not found');
    const decoded = await decodeCharacterCloudRow(row);
    const plan = await planCharacterRestore(decoded, localCharacters, mode);
    return {
      plan,
      recovery: this.recoveryFor(decoded.row),
      link: {
        accountId: account.id,
        legacyId: row.legacy_client_id,
        cloudId: row.id,
        serverVersion: row.server_version,
        contentFingerprint: decoded.contentFingerprint,
        pendingMutation: null,
      },
    };
  }

  recoveryFor(row: CharacterCloudRow): CharacterRecoveryDownload {
    return {
      format: 'rollkeeper-character-cloud-recovery',
      formatVersion: 1,
      downloadedAt: new Date().toISOString(),
      cloud: {
        id: row.id,
        legacyId: row.legacy_client_id,
        schemaVersion: row.schema_version,
        serverVersion: row.server_version,
        deletedAt: row.deleted_at,
      },
      payload: copyJsonForRecovery(row.payload),
    };
  }

  attachLink(link: CharacterCloudLink): void {
    this.links.save(link);
  }
}

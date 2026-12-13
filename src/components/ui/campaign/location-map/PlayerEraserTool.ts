import {
  EraserTool,
  type PointerState,
  type ToolContext,
} from '@fieldnotes/core';
import { playerLayerId } from './playerLayer';

export class PlayerEraserTool extends EraserTool {
  constructor(private readonly getCharacterId: () => string | null) {
    super({ radius: 12, mode: 'stroke' });
  }

  override onPointerDown(state: PointerState, ctx: ToolContext): void {
    super.onPointerDown(state, this.ownLayerContext(ctx));
  }

  override onPointerMove(state: PointerState, ctx: ToolContext): void {
    super.onPointerMove(state, this.ownLayerContext(ctx));
  }

  private ownLayerContext(ctx: ToolContext): ToolContext {
    const characterId = this.getCharacterId();
    const ownLayer = characterId ? playerLayerId(characterId) : null;
    return {
      ...ctx,
      // A remote stroke can arrive before its layer definition.
      isLayerLocked: id =>
        id !== ownLayer || (ctx.isLayerLocked?.(id) ?? false),
    };
  }
}

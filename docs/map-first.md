# Running a session from Maps

A DM should be able to prepare a crypt while the party explores a tavern,
bring the party over, run a fight and keep exploring on the same map.

## Decisions

- Follow Foundry's distinction between [viewing and activating a scene](https://foundryvtt.com/article/scenes/)
  and [starting combat from tokens](https://foundryvtt.com/article/combat/).
  Keep RollKeeper's existing campaign, map records, player sheets and encounters.
  Avoid a second copy of a map, a separate backup, or a new session to start.
- Treat fog, hidden objects and private notes independently. Roll20's
  [GM layer](https://help.roll20.net/hc/en-us/articles/360039674753-Toolbar-Overview)
  is a useful precedent. Use the existing Fieldnotes visibility controls.
- Keep Felt and Brass's single primary action. Show the audience's map name,
  keep tools compact, and put TV and map editing behind secondary actions.

## Delivery and acceptance

1. Presentation — open existing maps in the workspace. Browse privately,
   show or stop showing explicitly, follow changes from a player and an
   optional display, and preserve editing for backgrounds, fog and markers.
   A failed share must leave an honest status and a retry path.
2. Cast — persist map actors on the map. Place campaign characters with
   their portraits and ownership, NPCs and monsters without a linked encounter.
   Repeating party placement must not duplicate tokens. Prepare hidden enemies.
3. Combat — choose participants on the map, exclude bystanders, roll or set
   initiative and start with the existing encounter rules. Preserve token IDs,
   hide secrets from initiative, and return to free movement on end.
4. Integration — review player access on map changes, preview and fog.
   Test with the crypt image, refresh both sides, move an owned token,
   exercise turn changes and end combat, and repeat switching with a TV.
   Check legacy encounters, type checking, relevant tests, lint and design gates.

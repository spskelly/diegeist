// decides which screen refreshes get drawn. the game still reads input on every
// refresh, so a key press or tap is never late; only the picture waits, and only
// while nothing but torches, water and idle poses is moving.
export const FRAME_ACTIVE_MS = 1500; // longer than any effect without its own timer (homecoming bars, 1400 ms)
export const IDLE_FRAME_MS = 46; // every third refresh at 60 Hz: 20 a second
export const STROLL_FRAME_MS = 30; // every second refresh at 60 Hz: 30 a second

export class FramePacer {
  constructor() {
    this.scene = null;
    this.panel = null;
    this.activeAt = -Infinity;
    this.drawnAt = null;
  }

  // draw the next frame whatever happens, e.g. after a resize blanked the canvas
  redraw() {
    this.drawnAt = null;
  }

  // call before update, which uses the input up
  noteInput(input, now) {
    if (input && (input.pendingAction || input.pointerStart || input.heldKeys.size > 0)) this.activeAt = now;
  }

  // call after update; true when this frame should be drawn
  shouldDraw(game, now) {
    const { floatingTexts, lunges, projectiles } = game.combatVfx;
    const changed = game.state !== this.scene || game.townPanel !== this.panel;
    this.scene = game.state;
    this.panel = game.townPanel;
    if (changed || game.travel || game.townTravel || floatingTexts.length || lunges?.length || projectiles.length) this.activeAt = now;

    const strolling = game.state === 'town' && (game.townVillagers || []).some(v => v.px !== v.x || v.py !== v.y);
    const gap = now - this.activeAt < FRAME_ACTIVE_MS ? 0 : strolling ? STROLL_FRAME_MS : IDLE_FRAME_MS;
    // a clock that went backwards counts as overdue
    if (this.drawnAt !== null && now >= this.drawnAt && now - this.drawnAt < gap) return false;
    this.drawnAt = now;
    return true;
  }
}

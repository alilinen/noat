/** Announce a confirmed recovery once, never every minute or on a socket open. */
export class RateRecovery {
  private pending = true;
  private problem = false;
  private receipt = 0;
  private warnings = false;

  read(state: { confirmed: boolean; connected: boolean; warnings: boolean; receipt: number; real: boolean }, visible = true) {
    const problem = !state.confirmed || !state.connected || state.warnings;
    if (problem && !this.problem) this.pending = true;
    if (this.warnings && !state.warnings) this.pending = true;
    this.warnings = state.warnings;
    this.problem = problem;
    if (state.receipt === this.receipt) return null;
    this.receipt = state.receipt;
    if (!this.pending || !state.confirmed || !state.connected || !state.real) return null;
    this.pending = false;
    if (!visible) return null;
    // A successful request can still contain delayed observations. Never call
    // those fresh, and retain the per-currency age indicators.
    return state.warnings ? 'Rates checked · some delayed' : 'Rates up to date';
  }
}

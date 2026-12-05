/** Limita a frequência com que a posição é gravada; `flush` grava na hora. */
export class ProgressSaver {
  private last = -Infinity

  constructor(
    private readonly save: (pos: number, dur: number) => void,
    private readonly intervalMs = 5000,
    private readonly now: () => number = Date.now
  ) {}

  tick(pos: number, dur: number): void {
    if (this.now() - this.last >= this.intervalMs) this.flush(pos, dur)
  }

  flush(pos: number, dur: number): void {
    this.last = this.now()
    this.save(pos, dur)
  }
}

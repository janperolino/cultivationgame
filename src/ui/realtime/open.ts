// Whether the real-time fight prototype is open (plan.md, R0). The ?rt URL flag opens it in any build
// (the published one too, so friends can try it), and the dev console's `rt` command in dev; it lays
// over the whole stage.
import { create } from 'zustand';

interface RtOpen {
  open: boolean;
  setOpen(open: boolean): void;
}

export const useRtOpen = create<RtOpen>((set) => ({
  open: typeof location !== 'undefined' && new URLSearchParams(location.search).has('rt'),
  setOpen: (open) => set({ open }),
}));

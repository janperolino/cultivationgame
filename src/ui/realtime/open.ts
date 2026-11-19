// Whether the real-time fight prototype is open (plan.md, R0). Dev builds only: the console's `rt`
// command and the ?rt URL flag open it; it lays over the whole stage.
import { create } from 'zustand';

interface RtOpen {
  open: boolean;
  setOpen(open: boolean): void;
}

export const useRtOpen = create<RtOpen>((set) => ({
  open: typeof location !== 'undefined' && new URLSearchParams(location.search).has('rt'),
  setOpen: (open) => set({ open }),
}));

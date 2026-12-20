"use client";

// Helpers shared by several function views: saved items (signals, scripts,
// trades, notes), signal evaluation and small controls.

import { useCallback, useEffect, useState } from "react";
import type { Bar } from "@/lib/terminal/quant";
import * as q from "@/lib/terminal/quant";
import type { Study } from "@/lib/terminal/studies";
import { jfetch } from "../kit";

export type Item<T> = { id: number; kind: string; name: string; data: T; shared: boolean; created_at: string; updated_at: string; mine: boolean; author: string };

/** Your saved items of one kind, plus the ones others shared. */
export function useItems<T>(kind: string) {
  const [items, setItems] = useState<Item<T>[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    jfetch<{ items: Item<T>[] }>(`/api/vault/terminal/items?kind=${kind}`).then((j) => { setItems(j.items); setErr(null); }).catch((e) => setErr(e.message));
  }, [kind]);
  useEffect(load, [load]);
  const save = async (name: string, data: T, opts: { id?: number; shared?: boolean } = {}) => {
    const r = await jfetch<{ id: number }>("/api/vault/terminal/items", { method: "PUT", body: JSON.stringify({ kind, name, data, id: opts.id, shared: opts.shared ?? false }) });
    load();
    return r.id;
  };
  const remove = async (id: number) => {
    await jfetch(`/api/vault/terminal/items?id=${id}`, { method: "DELETE" });
    load();
  };
  return { items, err, save, remove, reload: load };
}

/* ---------------- signals ---------------- */
export type Cond = { id: string; op: ">" | "<" | "near"; v: number };
export type SignalDef = { dir: "long" | "short"; conds: Cond[]; hold: number; note?: string };

/** Does one condition hold on a catalogue read? `near` means price within v points of the study's price. */
export function condHolds(c: Cond, studies: Study[], last: number) {
  const s = studies.find((x) => x.id === c.id);
  if (!s || !Number.isFinite(s.value)) return null;
  if (c.op === "near") return Math.abs(last - s.value) <= c.v;
  return c.op === ">" ? s.value > c.v : s.value < c.v;
}
export function signalHolds(def: SignalDef, studies: Study[], last: number) {
  const r = def.conds.map((c) => condHolds(c, studies, last));
  if (!r.length || r.some((x) => x === null)) return null;
  return r.every(Boolean);
}

/** Forward move in points after bar i over `hold` bars, signed by direction. */
export function fwd(b: Bar[], i: number, hold: number, dir: "long" | "short") {
  const j = Math.min(b.length - 1, i + hold);
  if (j <= i) return NaN;
  return (b[j].c - b[i].c) * (dir === "long" ? 1 : -1);
}

/** Points-per-contract multipliers, for P&L in dollars. */
export const MULT: Record<string, number> = { NQ: 20, ES: 50, MNQ: 2, MES: 5 };

export function downloadText(name: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Session VWAP across many days (resets at 18:00 ET). */
export function sessionVwap(b: Bar[]) {
  const out: (number | null)[] = [];
  for (const d of q.byDay(b)) for (const v of q.vwapSeries(d.bars)) out.push(v.vwap);
  return out;
}

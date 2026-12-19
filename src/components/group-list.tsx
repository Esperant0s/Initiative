"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteGroup, leaveGroup, renameGroup, setGroupOrder } from "@/app/groups/actions";
import { input, secondaryButton } from "@/lib/ui";

export type GroupRow = { id: string; name: string; role: string };

/**
 * The dashboard's list of groups. "Manage" switches to a mode where you can
 * drag groups (or use the arrows) into your own order, rename groups you own,
 * and delete or leave them.
 */
export function GroupList({ groups: initial }: { groups: GroupRow[] }) {
  const [groups, setGroups] = useState(initial);
  const [managing, setManaging] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  // The server list changes after a create, rename or delete: start from it again.
  const [lastInitial, setLastInitial] = useState(initial);
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setGroups(initial);
  }

  function save(next: GroupRow[]) {
    const before = groups;
    setGroups(next);
    setError(null);
    startSaving(async () => {
      const result = await setGroupOrder(next.map((g) => g.id));
      if (result.error) {
        setGroups(before);
        setError(result.error);
      }
    });
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= groups.length || from === to) return;
    const next = [...groups];
    const [g] = next.splice(from, 1);
    next.splice(to, 0, g);
    save(next);
  }

  if (!managing) {
    return (
      <>
        <ul className="mb-3 divide-y divide-stone-100">
          {groups.map((g) => (
            <li key={g.id} className="flex items-center justify-between py-2">
              <Link href={`/groups/${g.id}`} className="font-medium underline-offset-2 hover:underline">
                {g.name}
              </Link>
              {g.role === "owner" && <span className="text-xs text-stone-500">Owner</span>}
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setManaging(true)} className={`${secondaryButton} mb-6`}>
          Manage groups
        </button>
      </>
    );
  }

  return (
    <>
      <p className="mb-2 text-sm text-stone-600">
        Drag groups (or use the arrows) to change their order. Only you see your order.
      </p>
      {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
      <ul className="mb-3 divide-y divide-stone-100" aria-busy={saving}>
        {groups.map((g, i) => (
          <li
            key={g.id}
            draggable
            onDragStart={(e) => {
              setDragId(g.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (!dragId) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
            }}
            onDrop={(e) => {
              e.preventDefault();
              const from = groups.findIndex((x) => x.id === dragId);
              setDragId(null);
              if (from >= 0) move(from, i);
            }}
            onDragEnd={() => setDragId(null)}
            className={`py-3 ${dragId === g.id ? "opacity-40" : ""}`}
          >
            <div className="flex items-center gap-2">
              <span className="cursor-grab select-none text-stone-400" aria-hidden="true" title="Drag to reorder">
                ⠿
              </span>
              <span className="flex-1 font-medium">{g.name}</span>
              {g.role === "owner" && <span className="text-xs text-stone-500">Owner</span>}
              <button
                type="button"
                onClick={() => move(i, i - 1)}
                disabled={i === 0}
                className={`${secondaryButton} disabled:opacity-30`}
                aria-label={`Move ${g.name} up`}
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => move(i, i + 1)}
                disabled={i === groups.length - 1}
                className={`${secondaryButton} disabled:opacity-30`}
                aria-label={`Move ${g.name} down`}
              >
                ↓
              </button>
            </div>
            <GroupActions group={g} />
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setManaging(false)} className={`${secondaryButton} mb-6`}>
        Done
      </button>
    </>
  );
}

function GroupActions({ group }: { group: GroupRow }) {
  const [open, setOpen] = useState<null | "rename" | "remove">(null);
  const owner = group.role === "owner";

  return (
    <div className="mt-1 pl-6 text-xs">
      <div className="flex gap-3">
        {owner && (
          <button type="button" className="text-stone-500 underline" onClick={() => setOpen(open === "rename" ? null : "rename")}>
            Rename
          </button>
        )}
        <button type="button" className="text-red-700 underline" onClick={() => setOpen(open === "remove" ? null : "remove")}>
          {owner ? "Delete" : "Leave"}
        </button>
      </div>

      {open === "rename" && (
        <form action={renameGroup} className="mt-2 flex gap-2">
          <input type="hidden" name="group_id" value={group.id} />
          <input type="hidden" name="from" value="dashboard" />
          <input name="name" required maxLength={80} defaultValue={group.name} className={`${input} text-sm`} aria-label="New name" />
          <button className={`${secondaryButton} shrink-0`}>Save</button>
        </form>
      )}

      {open === "remove" && (
        <form action={owner ? deleteGroup : leaveGroup} className="mt-2 rounded-md bg-red-50 p-3">
          <input type="hidden" name="group_id" value={group.id} />
          <input type="hidden" name="from" value="dashboard" />
          <p className="mb-2 text-red-800">
            {owner
              ? "This deletes the group, its polls, votes and sessions for everyone. It can't be undone."
              : "You'll leave this group. You can rejoin with an invite link."}
          </p>
          <div className="flex gap-2">
            <button className="rounded-md bg-red-700 px-3 py-1.5 text-white hover:bg-red-800">
              {owner ? `Yes, delete ${group.name}` : `Leave ${group.name}`}
            </button>
            <button type="button" className={secondaryButton} onClick={() => setOpen(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

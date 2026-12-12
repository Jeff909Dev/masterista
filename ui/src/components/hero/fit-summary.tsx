import { MODULE_LABELS, type LastFit } from "@shared/contract";
import { useRef, useState } from "react";
import { fitGroups, fitName, fitSummary } from "../../domain/fit";
import { signed } from "../../domain/format";
import { IconChevronDown } from "../icons";
import { Popover } from "../overlay/popover";

export function FitSummary({ fit }: { fit: LastFit }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLTableElement>(null);
  const empty = useRef<HTMLParagraphElement>(null);
  const groups = open ? fitGroups(fit) : [];
  const summary = fitSummary(fit);
  const action = fitName[fit.action];
  return (
    <>
      <button ref={anchor} type="button" aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? "fit-details" : undefined}
        aria-label={`Show changes from the last fit. ${action}. ${summary}`} title={`${action} · Show all changes`}
        className="col-span-4 flex h-6 min-w-0 cursor-pointer items-center gap-1 rounded-[2px] pr-1 pl-1.5 font-mono text-[10px] whitespace-nowrap @min-[480px]:text-[11px] tabular-nums text-[var(--foreground)] outline-none hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        onClick={() => setOpen(v => !v)}>
        <span className="mr-1 shrink-0 text-[10px] tracking-[0.1em] text-[var(--muted)]">LAST FIT</span>
        <span className="mr-auto truncate">{summary}</span>
        <IconChevronDown size={14} className="shrink-0 text-[var(--muted)]" />
      </button>
      {open && (
        <Popover anchorRef={anchor} initialFocusRef={groups.length ? list : empty} role="dialog" id="fit-details" ariaLabel="Last fit changes" matchWidth fitBelow
          className="@container flex flex-col overflow-hidden" onClose={() => setOpen(false)}>
          <div className="flex shrink-0 items-center justify-between px-3 py-2 text-[13px] font-semibold">
            {action}
            {fit.gainDb !== null && <span className="font-mono text-[11px] tabular-nums">LIMIT GAIN {signed(fit.gainDb)} dB</span>}
          </div>
          {groups.length ? (
            <table role="table" tabIndex={0} ref={list} aria-label="Settings before and after"
              className="block min-h-0 w-full overflow-y-auto overscroll-contain text-right font-mono text-[11px] leading-4 tabular-nums outline-none [scrollbar-color:var(--muted-foreground)_transparent] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)] @min-[480px]:text-[12px]">
              <thead role="rowgroup" className="sticky top-0 z-10 table w-full table-fixed bg-[var(--display)] text-[10px] leading-6 tracking-[0.1em] text-[var(--muted)]">
                <tr>
                  <th scope="col" className="w-[60px] pl-2 text-left">STAGE</th>
                  <th scope="col" className="w-[27%] text-left">SETTING</th>
                  <th scope="col" className="pr-2">BEFORE</th>
                  <th scope="col" className="pr-2">AFTER</th>
                </tr>
              </thead>
              {groups.map(({ stage, rows }) => (
                <tbody key={stage} role="rowgroup" className="table w-full table-fixed border-t border-[var(--border)]">
                  {rows.map(({ label, before, after }, i) => (
                    <tr key={label}>
                      {i === 0 && (
                        <th scope="rowgroup" rowSpan={rows.length} className="w-[60px] py-1 pl-2 text-left align-top text-[10px] tracking-[0.08em]">
                          {MODULE_LABELS[stage]}
                        </th>
                      )}
                      <th scope="row" className="w-[27%] py-1 text-left align-top font-sans font-normal">{label}</th>
                      <td className="py-1 pr-2 align-top whitespace-pre-line text-[var(--muted)]">{before}</td>
                      <td className="py-1 pr-2 align-top whitespace-pre-line">{after}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          ) : <p tabIndex={0} ref={empty} className="px-3 py-2 text-[12px] text-[var(--muted)]">No settings changed.</p>}
        </Popover>
      )}
    </>
  );
}

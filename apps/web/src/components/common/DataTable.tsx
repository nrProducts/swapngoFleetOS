import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { LoaderRing } from "./LoaderRing";
import { isPlaceholderRows } from "@/lib/placeholderRows";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { cn } from "@/lib/utils";

export interface DataTableColumn<T> {
  header: string;
  key: string;
  render: (row: T) => ReactNode;
  className?: string;
  hideOnMobile?: boolean;
  /** Backend sort field this column maps to. Presence makes the header clickable (requires `sort`/`onSortChange` on the table). */
  sortKey?: string;
}

export interface DataTableSort {
  by: string;
  dir: "asc" | "desc";
}

/**
 * Keeps a busy flag up for at least `ms` once it turns on, so a fast response
 * still shows the loader clearly instead of a one-frame flicker. Turning on is
 * immediate; only turning off is held back (via a timer, never a setState
 * during commit).
 */
function useMinVisible(busy: boolean, ms: number): boolean {
  const [held, setHeld] = useState(false);
  const since = useRef(0);

  useEffect(() => {
    if (busy) {
      since.current = Date.now();
      setHeld(true);
      return;
    }
    const left = ms - (Date.now() - since.current);
    if (left <= 0) { setHeld(false); return; }
    const t = setTimeout(() => setHeld(false), left);
    return () => clearTimeout(t);
  }, [busy, ms]);

  return busy || held;
}

/**
 * Generic responsive data table. On small screens it collapses to a stacked
 * card layout instead of a horizontally-scrolling table.
 */
const PIN = "max-sm:sticky max-sm:left-0 max-sm:bg-card max-sm:shadow-[inset_-1px_0_0_hsl(var(--border))]";
// The row's controls (⋯ menu, buttons) when they are the LAST column: pinned to the right edge so they are never off-screen.
const PIN_END = "max-sm:sticky max-sm:right-0 max-sm:bg-card max-sm:shadow-[inset_1px_0_0_hsl(var(--border))]";

export function DataTable<T extends { id: string }>({
  columns,
  data,
  isLoading,
  isError,
  onRetry,
  emptyTitle = "No records found",
  emptyDescription,
  onRowClick,
  onRowDoubleClick,
  expandedRowId,
  renderExpandedRow,
  sort,
  onSortChange,
  rowClassName,
  fill,
  noInnerScroll,
}: {
  columns: DataTableColumn<T>[];
  data: T[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  onRowClick?: (row: T) => void;
  /**
   * Opens a row only on a double click, for tables where a stray single click
   * (selecting text, reaching for a button) must not pop a dialog open. Text
   * selection is switched off on those rows, since a double click would
   * otherwise highlight a word in the cell.
   */
  onRowDoubleClick?: (row: T) => void;
  /** id of the row whose expanded panel (via renderExpandedRow) is open. */
  expandedRowId?: string | null;
  /** Renders inline below a row when its id matches expandedRowId. */
  renderExpandedRow?: (row: T) => ReactNode;
  /** Current sort state. Columns whose `sortKey` matches `sort.by` show a directional indicator. */
  sort?: DataTableSort;
  /** Called with a column's `sortKey` when its header is clicked. Toggling asc/desc is the caller's responsibility. */
  onSortChange?: (sortKey: string) => void;
  /** Optional per-row conditional classes (e.g. highlighting), applied to both the desktop row and the mobile stacked card. */
  rowClassName?: (row: T) => string | undefined;
  /**
   * Fill the height the parent gives it instead of the default viewport-based cap.
   * The parent must be a flex column with a bounded height (e.g.
   * `flex min-h-0 flex-1 flex-col`) so a footer such as <Pagination /> stays put
   * below the scrolling rows. Rows scroll inside the grid either way, header pinned.
   */
  fill?: boolean;
  /**
   * For a table that is one section of a longer page (e.g. a dashboard): every row is
   * shown and the page itself scrolls, so the pager follows the last row with no
   * inner scroll box or pinned header.
   */
  noInnerScroll?: boolean;
}) {
  // The previous result, kept on screen while a new filter/page/sort loads —
  // see lib/placeholderRows. Shown dimmed under the loader, not replaced.
  const refreshing = useMinVisible(isPlaceholderRows(data), 450);

  const pinIdx = columns.findIndex((c) => !c.hideOnMobile && !!c.header);
  const lastIdx = columns.reduce((acc, c, i) => (c.hideOnMobile ? acc : i), -1);
  const last = columns[lastIdx];
  const pinEndIdx = last && (!last.header || /^actions?$/i.test(last.header.trim())) && lastIdx !== pinIdx ? lastIdx : -1;

  // First load (nothing to show yet), or a refresh that has no old rows to keep.
  if (isLoading || (refreshing && data.length === 0)) {
    return (
      <div className={cn("flex items-center justify-center py-16", fill && "min-h-0 flex-1")}>
        <LoaderRing size="sm" />
      </div>
    );
  }
  if (isError) return <ErrorState onRetry={onRetry} />;
  if (data.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} />;

  // Rows always scroll inside the grid, never the whole page: `fill` takes the height its
  // parent gives it; otherwise the grid is capped to what is left of the viewport (with a
  // floor, so a short window scrolls the page instead of squashing the grid).
  return (
    // `relative` wrapper so the refresh overlay covers the visible grid rather
    // than scrolling away with the rows inside it.
    <div className={cn("relative", fill && !noInnerScroll && "flex min-h-0 flex-1 flex-col")} aria-busy={refreshing}>
    {refreshing && (
      <div className="absolute inset-0 z-20 flex items-center justify-center bg-muted/40 backdrop-blur-[1px] animate-fade-in">
        <LoaderRing size="sm" />
      </div>
    )}
    <div
      className={cn(
        refreshing && "pointer-events-none opacity-60 transition-opacity",
        // noInnerScroll still scrolls sideways when the columns are wider than the card
        noInnerScroll ? "overflow-x-auto" : "overflow-auto",
        "scrollbar-thin",
        !noInnerScroll && (fill ? "min-h-0 flex-1" : "max-h-[max(20rem,calc(100vh-24rem))]"),
        // Phone: the table is as tall as its rows (the PAGE scrolls vertically, never a box inside it) and
        // slides sideways for the columns that do not fit.
        "max-sm:max-h-none max-sm:overflow-x-auto",
      )}
    >
      {/* One table at every size. On a phone it is compact: small type and padding so many rows fit, columns
          marked hideOnMobile are dropped, and the first labelled column stays pinned while the rest slide. */}
      <div>
        <table className="w-full min-w-[640px] text-sm max-sm:w-max max-sm:min-w-full max-sm:text-xs">
          <thead>
            <tr className="text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {columns.map((col, ci) => {
                const sortable = col.sortKey && onSortChange;
                const active = sortable && sort?.by === col.sortKey;
                return (
                  <th
                    key={col.key}
                    className={cn(
                      "bg-card px-4 py-3 font-medium max-sm:px-2 max-sm:py-2 max-sm:text-[0.625rem]",
                      col.hideOnMobile && "max-sm:hidden",
                      ci === pinIdx && cn(PIN, "max-sm:z-20 max-sm:shadow-[inset_-1px_-1px_0_hsl(var(--border))]"),
                      ci === pinEndIdx && cn(PIN_END, "max-sm:z-20 max-sm:shadow-[inset_1px_-1px_0_hsl(var(--border))]"),
                      // a border on the <tr> would scroll away from a sticky cell, so draw the line as an inset shadow
                      "shadow-[inset_0_-1px_0_hsl(var(--border))]",
                      !noInnerScroll && "sticky top-0 z-10",
                      col.className,
                    )}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => onSortChange(col.sortKey!)}
                        className={cn(
                          "inline-flex items-center gap-1 transition-smooth hover:text-foreground",
                          active && "text-foreground"
                        )}
                      >
                        {col.header}
                        {active ? (
                          sort!.dir === "asc" ? (
                            <ArrowUp className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.map((row) => (
              <Fragment key={row.id}>
                <tr
                  className={cn(
                    "transition-smooth hover:bg-card-hover",
                    (onRowClick || onRowDoubleClick) && "cursor-pointer",
                    onRowDoubleClick && "select-none",
                  )}
                  onClick={() => onRowClick?.(row)}
                  onDoubleClick={() => onRowDoubleClick?.(row)}
                >
                  {columns.map((col, i) => (
                    <td
                      key={col.key}
                      className={cn(
                        "px-4 py-3 align-middle max-sm:px-2 max-sm:py-2",
                        col.hideOnMobile && "max-sm:hidden",
                        i === pinIdx && cn(PIN, "max-sm:z-[1]"),
                        i === pinEndIdx && cn(PIN_END, "max-sm:z-[1]"),
                        col.className,
                        i === 0 && rowClassName?.(row),
                      )}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
                {renderExpandedRow && expandedRowId === row.id && (
                  <tr className="bg-card-hover/40">
                    <td colSpan={columns.length} className="px-4 py-4 max-sm:px-2 max-sm:py-3" onClick={(e) => e.stopPropagation()}>
                      {/* on a phone the panel stays in view while the table slides sideways under it */}
                      <div className="max-sm:sticky max-sm:left-2 max-sm:w-[calc(100vw-3.5rem)]">{renderExpandedRow(row)}</div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
    </div>
  );
}

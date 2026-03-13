import * as React from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export interface VirtualizedTableColumn<T> {
  key: string;
  header: React.ReactNode;
  width?: string | number;
  className?: string;
  render: (item: T, index: number) => React.ReactNode;
}

export interface VirtualizedTableProps<T> {
  data: T[];
  columns: VirtualizedTableColumn<T>[];
  rowHeight?: number;
  maxHeight?: number;
  className?: string;
  headerClassName?: string;
  rowClassName?: string | ((item: T, index: number) => string);
  emptyMessage?: React.ReactNode;
  getRowKey: (item: T) => string;
  onRowClick?: (item: T, index: number) => void;
  overscan?: number;
}

export function VirtualizedTable<T>({
  data,
  columns,
  rowHeight = 48,
  maxHeight = 400,
  className,
  headerClassName,
  rowClassName,
  emptyMessage = "No data available",
  getRowKey,
  onRowClick,
  overscan = 5,
}: VirtualizedTableProps<T>) {
  const parentRef = React.useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: data.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan,
  });

  const virtualRows = virtualizer.getVirtualItems();

  // If data is small (< 50 items), use regular table for simplicity
  if (data.length < 50) {
    return (
      <Table className={className}>
        <TableHeader className={headerClassName}>
          <TableRow>
            {columns.map((column) => (
              <TableHead
                key={column.key}
                className={cn("text-sm", column.className)}
                style={{ width: column.width }}
              >
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                className="h-24 text-center text-muted-foreground"
              >
                {emptyMessage}
              </TableCell>
            </TableRow>
          ) : (
            data.map((item, index) => (
              <TableRow
                key={getRowKey(item)}
                className={cn(
                  "text-sm",
                  typeof rowClassName === "function"
                    ? rowClassName(item, index)
                    : rowClassName,
                  onRowClick && "cursor-pointer hover:bg-muted/50"
                )}
                onClick={() => onRowClick?.(item, index)}
              >
                {columns.map((column) => (
                  <TableCell
                    key={column.key}
                    className={cn("py-3", column.className)}
                    style={{ width: column.width }}
                  >
                    {column.render(item, index)}
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    );
  }

  // Virtualized table for large datasets
  return (
    <div className={cn("w-full", className)}>
      {/* Fixed header */}
      <Table>
        <TableHeader className={headerClassName}>
          <TableRow>
            {columns.map((column) => (
              <TableHead
                key={column.key}
                className={cn("text-sm", column.className)}
                style={{ width: column.width }}
              >
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
      </Table>

      {/* Virtualized body */}
      <div
        ref={parentRef}
        className="overflow-auto"
        style={{ maxHeight: maxHeight }}
      >
        <div
          style={{
            height: `${virtualizer.getTotalSize()}px`,
            width: "100%",
            position: "relative",
          }}
        >
          {data.length === 0 ? (
            <div className="flex items-center justify-center h-24 text-muted-foreground">
              {emptyMessage}
            </div>
          ) : (
            virtualRows.map((virtualRow) => {
              const item = data[virtualRow.index];
              return (
                <div
                  key={getRowKey(item)}
                  className={cn(
                    "absolute top-0 left-0 w-full flex items-center border-b border-border text-sm",
                    typeof rowClassName === "function"
                      ? rowClassName(item, virtualRow.index)
                      : rowClassName,
                    onRowClick && "cursor-pointer hover:bg-muted/50"
                  )}
                  style={{
                    height: `${rowHeight}px`,
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  onClick={() => onRowClick?.(item, virtualRow.index)}
                >
                  {columns.map((column) => (
                    <div
                      key={column.key}
                      className={cn("px-4 py-3", column.className)}
                      style={{ width: column.width, flex: column.width ? "none" : 1 }}
                    >
                      {column.render(item, virtualRow.index)}
                    </div>
                  ))}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

// Hook to easily create virtualized table for common patterns
export function useVirtualizedTableData<T>(
  data: T[] | undefined,
  pageSize: number = 50
) {
  const [visibleCount, setVisibleCount] = React.useState(pageSize);

  const loadMore = React.useCallback(() => {
    setVisibleCount((prev) => Math.min(prev + pageSize, data?.length || 0));
  }, [data?.length, pageSize]);

  const resetCount = React.useCallback(() => {
    setVisibleCount(pageSize);
  }, [pageSize]);

  const visibleData = React.useMemo(
    () => data?.slice(0, visibleCount) || [],
    [data, visibleCount]
  );

  const hasMore = (data?.length || 0) > visibleCount;

  return {
    visibleData,
    loadMore,
    resetCount,
    hasMore,
    totalCount: data?.length || 0,
    visibleCount,
  };
}

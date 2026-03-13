import { useState, useRef, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X, ChevronDown, Check, Search } from "lucide-react";
import { cn } from "@/lib/utils";

type Option = {
    value: string;
    label: string;
};

type ChipSelectProps = {
    value: string[];
    onChange: (values: string[]) => void;
    options: readonly Option[];
    placeholder?: string;
    searchPlaceholder?: string;
    disabled?: boolean;
    className?: string;
    allowCustom?: boolean;
    maxDisplayChips?: number;
    "data-testid"?: string;
    invalid?: boolean;
};

export function ChipSelect({
    value,
    onChange,
    options,
    placeholder = "Select...",
    searchPlaceholder = "Search...",
    disabled = false,
    className,
    allowCustom = false,
    maxDisplayChips = 10,
    "data-testid": dataTestId,
    invalid = false,
}: ChipSelectProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [search, setSearch] = useState("");
    const containerRef = useRef<HTMLDivElement>(null);

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const filteredOptions = options.filter(
        (opt) =>
            opt.label.toLowerCase().includes(search.toLowerCase()) ||
            opt.value.toLowerCase().includes(search.toLowerCase())
    );

    const toggleOption = (optValue: string) => {
        if (value.includes(optValue)) {
            onChange(value.filter((v) => v !== optValue));
        } else {
            onChange([...value, optValue]);
        }
    };

    const removeChip = (optValue: string) => {
        onChange(value.filter((v) => v !== optValue));
    };

    const addCustomValue = () => {
        const trimmed = search.trim();
        if (trimmed && !value.includes(trimmed)) {
            onChange([...value, trimmed]);
            setSearch("");
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter" && allowCustom && search.trim()) {
            e.preventDefault();
            addCustomValue();
        } else if (e.key === "Escape") {
            setIsOpen(false);
        }
    };

    const displayedChips = value.slice(0, maxDisplayChips);
    const remainingCount = value.length - maxDisplayChips;

    return (
        <div ref={containerRef} className={cn("relative w-full", className)}>
            {/* Trigger Button */}
            <Button
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={isOpen}
                aria-invalid={invalid}
                disabled={disabled}
                onClick={() => setIsOpen(!isOpen)}
                className={cn(
                    "w-full h-8 justify-between px-2 py-1 font-normal text-xs",
                    !value.length && "text-muted-foreground",
                    invalid && "border-destructive focus-visible:ring-destructive"
                )}
                data-testid={dataTestId}
            >
                <div className="flex flex-wrap gap-0.5 items-center flex-1 min-w-0 overflow-hidden">
                    {value.length === 0 ? (
                        <span className="text-muted-foreground truncate">{placeholder}</span>
                    ) : (
                        <>
                            {displayedChips.slice(0, 2).map((v) => {
                                const opt = options.find((o) => o.value === v);
                                return (
                                    <Badge
                                        key={v}
                                        variant="secondary"
                                        className="text-[9px] px-1 py-0 h-4 gap-0.5 font-normal shrink-0 max-w-[80px] truncate"
                                    >
                                        <span className="truncate">{opt?.label || v}</span>
                                        <span
                                            role="button"
                                            tabIndex={0}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                removeChip(v);
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.stopPropagation();
                                                    removeChip(v);
                                                }
                                            }}
                                            className="hover:text-destructive cursor-pointer"
                                        >
                                            <X className="h-2 w-2" />
                                        </span>
                                    </Badge>
                                );
                            })}
                            {value.length > 2 && (
                                <span className="text-[9px] text-muted-foreground">+{value.length - 2}</span>
                            )}
                        </>
                    )}
                </div>
                <ChevronDown className={cn("h-3 w-3 shrink-0 opacity-50 transition-transform ml-1", isOpen && "rotate-180")} />
            </Button>

            {/* Dropdown */}
            {isOpen && (
                <div className="absolute z-50 mt-1 w-full bg-popover border rounded-md shadow-lg overflow-hidden">
                    {/* Search Input */}
                    <div className="p-2 border-b">
                        <div className="relative">
                            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                            <Input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                onKeyDown={handleKeyDown}
                                placeholder={searchPlaceholder}
                                className="h-8 pl-7 text-sm"
                                autoFocus
                            />
                        </div>
                    </div>

                    {/* Options List */}
                    <div className="max-h-[200px] overflow-y-auto p-1">
                        {filteredOptions.length === 0 ? (
                            <div className="py-3 text-center text-xs text-muted-foreground">
                                {allowCustom && search.trim() ? (
                                    <button
                                        type="button"
                                        onClick={addCustomValue}
                                        className="text-primary hover:underline"
                                    >
                                        Add "{search.trim()}"
                                    </button>
                                ) : (
                                    "No results found"
                                )}
                            </div>
                        ) : (
                            filteredOptions.map((opt, index) => {
                                const isSelected = value.includes(opt.value);
                                return (
                                    <button
                                        key={opt.value || `empty-${index}`}
                                        type="button"
                                        onClick={() => toggleOption(opt.value)}
                                        className={cn(
                                            "w-full flex items-center gap-2 px-2 py-1.5 text-left text-xs rounded-sm",
                                            "hover:bg-accent transition-colors",
                                            isSelected && "bg-accent/50"
                                        )}
                                    >
                                        <div
                                            className={cn(
                                                "h-3.5 w-3.5 border rounded flex items-center justify-center shrink-0",
                                                isSelected ? "bg-primary border-primary text-primary-foreground" : "border-muted-foreground/30"
                                            )}
                                        >
                                            {isSelected && <Check className="h-2.5 w-2.5" />}
                                        </div>
                                        <span className="truncate">{opt.label}</span>
                                    </button>
                                );
                            })
                        )}
                    </div>

                    {/* Custom value hint */}
                    {allowCustom && search.trim() && !options.some((o) => o.value === search.trim()) && (
                        <div className="p-2 border-t text-[10px] text-muted-foreground text-center">
                            Press Enter to add custom value
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

import { useState, useRef, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Check, X, Loader2, Globe, Building2, Briefcase, GraduationCap, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export type ParameterType = "LOCATION" | "INDUSTRY" | "COMPANY" | "JOB_TITLE" | "SCHOOL" | "SKILL";

interface ParameterItem {
    id: string;
    title: string;
    picture_url?: string;
}

interface LinkedInParameterSelectorProps {
    type: ParameterType;
    accountId: string;
    selectedIds: string[];
    onChange: (ids: string[]) => void;
    placeholder?: string;
}

const typeConfig = {
    LOCATION: { label: "Location", icon: Globe },
    INDUSTRY: { label: "Industry", icon: Briefcase },
    COMPANY: { label: "Company", icon: Building2 },
    JOB_TITLE: { label: "Job Title", icon: Briefcase },
    SCHOOL: { label: "School", icon: GraduationCap },
    SKILL: { label: "Skill", icon: Check },
};

export function LinkedInParameterSelector({
    type,
    accountId,
    selectedIds,
    onChange,
    placeholder = "Search and add...",
}: LinkedInParameterSelectorProps) {
    const [search, setSearch] = useState("");
    const [isFocused, setIsFocused] = useState(false);
    const [selectedItems, setSelectedItems] = useState<ParameterItem[]>([]);
    const containerRef = useRef<HTMLDivElement>(null);

    // Use "pool" as fallback when no specific account is provided
    const effectiveAccountId = accountId || "pool";

    const { data, isLoading } = useQuery({
        queryKey: ["/api/linkedin/search/parameters", { type, account_id: effectiveAccountId, keywords: search }],
        queryFn: async () => {
            if (!search || search.length < 2) return { items: [] };
            const res = await fetch(`/api/linkedin/search/parameters?type=${type}&account_id=${effectiveAccountId}&keywords=${encodeURIComponent(search)}&limit=10`);
            if (!res.ok) throw new Error("Failed to fetch parameters");
            return res.json();
        },
        enabled: search.length >= 2 && isFocused,
    });

    const Icon = typeConfig[type].icon;

    // Handle clicking outside to close suggestions
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsFocused(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const toggleItem = (item: ParameterItem) => {
        if (selectedIds.includes(item.id)) {
            onChange(selectedIds.filter((id) => id !== item.id));
            setSelectedItems(selectedItems.filter((i) => i.id !== item.id));
        } else {
            onChange([...selectedIds, item.id]);
            setSelectedItems([...selectedItems, item]);
        }
        setSearch(""); // Clear search after selection
    };

    const removeItem = (id: string) => {
        onChange(selectedIds.filter((sid) => sid !== id));
        setSelectedItems(selectedItems.filter((i) => i.id !== id));
    };

    return (
        <div className="space-y-2 relative" ref={containerRef}>
            <div className={cn(
                "flex items-center gap-2 px-3 py-1.5 rounded-md border bg-background ring-offset-background transition-all",
                isFocused ? "ring-2 ring-primary ring-offset-1 border-primary" : "border-input"
            )}>
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                <input
                    className="flex-1 bg-transparent border-none outline-none text-sm placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 min-w-[100px]"
                    placeholder={placeholder}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onFocus={() => setIsFocused(true)}
                />
                {isLoading && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
                {!isLoading && !search && <Search className="h-3.3 w-3.5 text-muted-foreground opacity-50" />}
            </div>

            {/* Suggestions Dropdown */}
            {isFocused && search.length >= 2 && (
                <div className="absolute z-50 w-full mt-1 bg-popover text-popover-foreground border rounded-md shadow-lg overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                    <div className="max-h-[200px] overflow-y-auto p-1">
                        {data?.items?.length > 0 ? (
                            data.items.map((item: ParameterItem) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => toggleItem(item)}
                                    className={cn(
                                        "flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded-sm hover:bg-accent hover:text-accent-foreground text-left transition-colors",
                                        selectedIds.includes(item.id) && "bg-accent/50"
                                    )}
                                >
                                    <div className={cn(
                                        "flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-primary transition-colors",
                                        selectedIds.includes(item.id) ? "bg-primary text-primary-foreground" : "opacity-30"
                                    )}>
                                        {selectedIds.includes(item.id) && <Check className="h-3 w-3" />}
                                    </div>
                                    {item.picture_url && (
                                        <img src={item.picture_url} className="w-5 h-5 rounded-sm object-cover shrink-0" alt="" />
                                    )}
                                    <span className="flex-1 truncate">{item.title}</span>
                                </button>
                            ))
                        ) : !isLoading ? (
                            <div className="px-2 py-3 text-xs text-center text-muted-foreground">
                                No LinkedIn {typeConfig[type].label.toLowerCase()}s found.
                            </div>
                        ) : null}
                    </div>
                </div>
            )}

            {/* Selected Tags */}
            {selectedIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {selectedIds.map((id) => {
                        const item = selectedItems.find(i => i.id === id);
                        return (
                            <Badge key={id} variant="secondary" className="gap-1 pl-1 py-0.5 h-auto text-xs font-normal border-primary/10">
                                {item?.picture_url && <img src={item.picture_url} className="w-4 h-4 rounded-sm shrink-0" alt="" />}
                                <span className="max-w-[150px] truncate">{item?.title || id}</span>
                                <button
                                    type="button"
                                    onClick={() => removeItem(id)}
                                    className="ml-0.5 p-0.5 hover:bg-destructive hover:text-destructive-foreground rounded-full transition-colors"
                                >
                                    <X className="h-2.5 w-2.5" />
                                </button>
                            </Badge>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

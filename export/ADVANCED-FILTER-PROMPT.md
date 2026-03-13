# Unified Prompt: Advanced Filter Dialog for LinkedIn Post Targeting

Copy everything between "PROMPT START" and "PROMPT END" into your other Replit project's agent chat.

---

## PROMPT START

I need you to add an "Advanced Filter" feature for targeting LinkedIn posts. This is a dialog popup where users create and edit filter rules that define which LinkedIn post authors to target or exclude. My app already has Languages and Locations fields, so do NOT include those -- only add the fields described below.

### What to Build

A full CRUD page with:
1. **Summary stats** bar at top (4 cards: total filters, total keywords, total signals, active count)
2. **Table** listing all saved filters with columns: Rule Name, Keywords count, Exclusions count, Actions (edit/delete)
3. **Create/Edit Dialog** popup with a two-column filter editor form
4. **Delete confirmation** dialog with warning about affected campaigns

### The Filter Editor Form (inside the dialog)

Two-column layout:

**LEFT COLUMN - "Core Filters"** (with icon header):
- **Rule Name** (text input, required, spans 2/3 width at top alongside Language which you skip)
- **Posts By** (select dropdown): "All (Profiles & Pages)", "Profiles Only", "Pages Only"
- **Follower Range** (two number inputs side by side): Min / Max with "to" label between
- **Industries** (ChipSelect with searchable dropdown + custom entry allowed, uses LINKEDIN_INDUSTRIES constant list)

**RIGHT COLUMN - "Profile Filters"** (with icon header):
- **Profile Headline** section with two side-by-side ChipSelects:
  - "Must Include" (green label, uses COMMON_TITLES suggestions, allows custom)
  - "Must Exclude" (red label, uses COMMON_TITLES suggestions, allows custom)
- **Current Positions** section with two side-by-side ChipSelects:
  - "Must Include" (green label, uses COMMON_POSITIONS suggestions, allows custom)
  - "Must Exclude" (red label, uses COMMON_POSITIONS suggestions, allows custom)
- **Profile Badges** (ChipSelect with predefined options):
  - Premium Member, Open Profile (InMail), Open to Work, Hiring, 1st/2nd/3rd+ Connection, Company Page, Personal Profile

### Required Components

#### 1. `ChipSelect` Component - Multi-select dropdown with chips

A searchable multi-select dropdown that displays selected values as removable chip badges. Key features:
- Trigger button shows up to 2 chips with "+N" overflow count
- Dropdown with search input and checkbox-style option list
- `allowCustom` prop lets users type and press Enter to add values not in the predefined list
- Supports `invalid` state for form validation

```tsx
import { useState, useRef, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X, ChevronDown, Check, Search } from "lucide-react";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string };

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
    value, onChange, options, placeholder = "Select...", searchPlaceholder = "Search...",
    disabled = false, className, allowCustom = false, maxDisplayChips = 10,
    "data-testid": dataTestId, invalid = false,
}: ChipSelectProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [search, setSearch] = useState("");
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) setIsOpen(false);
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const filteredOptions = options.filter(
        (opt) => opt.label.toLowerCase().includes(search.toLowerCase()) || opt.value.toLowerCase().includes(search.toLowerCase())
    );

    const toggleOption = (optValue: string) => {
        if (value.includes(optValue)) onChange(value.filter((v) => v !== optValue));
        else onChange([...value, optValue]);
    };

    const removeChip = (optValue: string) => onChange(value.filter((v) => v !== optValue));

    const addCustomValue = () => {
        const trimmed = search.trim();
        if (trimmed && !value.includes(trimmed)) { onChange([...value, trimmed]); setSearch(""); }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter" && allowCustom && search.trim()) { e.preventDefault(); addCustomValue(); }
        else if (e.key === "Escape") setIsOpen(false);
    };

    return (
        <div ref={containerRef} className={cn("relative w-full", className)}>
            <Button type="button" variant="outline" role="combobox" aria-expanded={isOpen} aria-invalid={invalid} disabled={disabled}
                onClick={() => setIsOpen(!isOpen)}
                className={cn("w-full h-8 justify-between px-2 py-1 font-normal text-xs", !value.length && "text-muted-foreground", invalid && "border-destructive focus-visible:ring-destructive")}
                data-testid={dataTestId}>
                <div className="flex flex-wrap gap-0.5 items-center flex-1 min-w-0 overflow-hidden">
                    {value.length === 0 ? (
                        <span className="text-muted-foreground truncate">{placeholder}</span>
                    ) : (
                        <>
                            {value.slice(0, 2).map((v) => {
                                const opt = options.find((o) => o.value === v);
                                return (
                                    <Badge key={v} variant="secondary" className="text-[9px] px-1 py-0 h-4 gap-0.5 font-normal shrink-0 max-w-[80px] truncate">
                                        <span className="truncate">{opt?.label || v}</span>
                                        <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); removeChip(v); }}
                                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); removeChip(v); } }}
                                            className="hover:text-destructive cursor-pointer"><X className="h-2 w-2" /></span>
                                    </Badge>
                                );
                            })}
                            {value.length > 2 && <span className="text-[9px] text-muted-foreground">+{value.length - 2}</span>}
                        </>
                    )}
                </div>
                <ChevronDown className={cn("h-3 w-3 shrink-0 opacity-50 transition-transform ml-1", isOpen && "rotate-180")} />
            </Button>

            {isOpen && (
                <div className="absolute z-50 mt-1 w-full bg-popover border rounded-md shadow-lg overflow-hidden">
                    <div className="p-2 border-b">
                        <div className="relative">
                            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                            <Input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={handleKeyDown}
                                placeholder={searchPlaceholder} className="h-8 pl-7 text-sm" autoFocus />
                        </div>
                    </div>
                    <div className="max-h-[200px] overflow-y-auto p-1">
                        {filteredOptions.length === 0 ? (
                            <div className="py-3 text-center text-xs text-muted-foreground">
                                {allowCustom && search.trim() ? (
                                    <button type="button" onClick={addCustomValue} className="text-primary hover:underline">Add "{search.trim()}"</button>
                                ) : "No results found"}
                            </div>
                        ) : (
                            filteredOptions.map((opt, index) => {
                                const isSelected = value.includes(opt.value);
                                return (
                                    <button key={opt.value || `empty-${index}`} type="button" onClick={() => toggleOption(opt.value)}
                                        className={cn("w-full flex items-center gap-2 px-2 py-1.5 text-left text-xs rounded-sm hover:bg-accent transition-colors", isSelected && "bg-accent/50")}>
                                        <div className={cn("h-3.5 w-3.5 border rounded flex items-center justify-center shrink-0",
                                            isSelected ? "bg-primary border-primary text-primary-foreground" : "border-muted-foreground/30")}>
                                            {isSelected && <Check className="h-2.5 w-2.5" />}
                                        </div>
                                        <span className="truncate">{opt.label}</span>
                                    </button>
                                );
                            })
                        )}
                    </div>
                    {allowCustom && search.trim() && !options.some((o) => o.value === search.trim()) && (
                        <div className="p-2 border-t text-[10px] text-muted-foreground text-center">Press Enter to add custom value</div>
                    )}
                </div>
            )}
        </div>
    );
}
```

#### 2. Constants Data - Suggestion lists for ChipSelect dropdowns

```typescript
export const LINKEDIN_INDUSTRIES = [
    { value: "Software Development", label: "Software Development" },
    { value: "IT Services and IT Consulting", label: "IT Services and IT Consulting" },
    { value: "Computer Hardware Manufacturing", label: "Computer Hardware Manufacturing" },
    { value: "Technology, Information and Internet", label: "Technology, Information and Internet" },
    { value: "Computer and Network Security", label: "Computer and Network Security" },
    { value: "Semiconductor Manufacturing", label: "Semiconductor Manufacturing" },
    { value: "Telecommunications", label: "Telecommunications" },
    { value: "Data Infrastructure and Analytics", label: "Data Infrastructure and Analytics" },
    { value: "Financial Services", label: "Financial Services" },
    { value: "Banking", label: "Banking" },
    { value: "Investment Banking", label: "Investment Banking" },
    { value: "Investment Management", label: "Investment Management" },
    { value: "Venture Capital and Private Equity", label: "Venture Capital and Private Equity" },
    { value: "Insurance", label: "Insurance" },
    { value: "Accounting", label: "Accounting" },
    { value: "Capital Markets", label: "Capital Markets" },
    { value: "Hospitals and Health Care", label: "Hospitals and Health Care" },
    { value: "Pharmaceutical Manufacturing", label: "Pharmaceutical Manufacturing" },
    { value: "Biotechnology Research", label: "Biotechnology Research" },
    { value: "Wellness and Fitness Services", label: "Wellness and Fitness Services" },
    { value: "Manufacturing", label: "Manufacturing" },
    { value: "Automotive", label: "Automotive" },
    { value: "Aviation and Aerospace", label: "Aviation and Aerospace" },
    { value: "Food and Beverage Manufacturing", label: "Food and Beverage Manufacturing" },
    { value: "Consumer Goods", label: "Consumer Goods" },
    { value: "Oil and Gas", label: "Oil and Gas" },
    { value: "Renewable Energy", label: "Renewable Energy" },
    { value: "Utilities", label: "Utilities" },
    { value: "Business Consulting and Services", label: "Business Consulting and Services" },
    { value: "Legal Services", label: "Legal Services" },
    { value: "Human Resources Services", label: "Human Resources Services" },
    { value: "Staffing and Recruiting", label: "Staffing and Recruiting" },
    { value: "Market Research", label: "Market Research" },
    { value: "Advertising Services", label: "Advertising Services" },
    { value: "Public Relations and Communications", label: "Public Relations and Communications" },
    { value: "Entertainment Providers", label: "Entertainment Providers" },
    { value: "Broadcast Media Production", label: "Broadcast Media Production" },
    { value: "Gaming", label: "Gaming" },
    { value: "Retail", label: "Retail" },
    { value: "E-Learning Providers", label: "E-Learning Providers" },
    { value: "Real Estate", label: "Real Estate" },
    { value: "Construction", label: "Construction" },
    { value: "Architecture and Planning", label: "Architecture and Planning" },
    { value: "Education", label: "Education" },
    { value: "Higher Education", label: "Higher Education" },
    { value: "Professional Training and Coaching", label: "Professional Training and Coaching" },
    { value: "Government Administration", label: "Government Administration" },
    { value: "Non-profit Organizations", label: "Non-profit Organizations" },
    { value: "Transportation, Logistics, Supply Chain", label: "Transportation, Logistics, Supply Chain" },
    { value: "Hospitality", label: "Hospitality" },
    { value: "Design Services", label: "Design Services" },
    { value: "Environmental Services", label: "Environmental Services" },
    { value: "Research Services", label: "Research Services" },
] as const;

export const COMMON_TITLES = [
    "CEO", "CTO", "CFO", "COO", "CMO", "CIO", "CISO",
    "Founder", "Co-Founder",
    "President", "Vice President", "VP",
    "Director", "Senior Director", "Managing Director",
    "Head of", "Chief",
    "Manager", "Senior Manager",
    "Engineer", "Senior Engineer", "Staff Engineer", "Principal Engineer",
    "Developer", "Senior Developer",
    "Architect", "Solutions Architect", "Enterprise Architect",
    "Analyst", "Senior Analyst", "Business Analyst",
    "Consultant", "Senior Consultant", "Principal Consultant",
    "Partner", "Managing Partner",
    "Owner", "Proprietor",
] as const;

export const COMMON_POSITIONS = [
    "Sales", "Business Development", "Account Executive",
    "Marketing", "Growth", "Product Marketing",
    "Product", "Product Management",
    "Engineering", "Software Engineering", "DevOps",
    "Design", "UX", "UI",
    "Data", "Data Science", "Analytics",
    "Finance", "Accounting", "FP&A",
    "HR", "Human Resources", "People Operations", "Talent",
    "Operations", "Business Operations",
    "Customer Success", "Customer Support", "Client Services",
    "Legal", "Compliance",
    "IT", "Information Technology", "Infrastructure",
    "Research", "R&D",
    "Strategy", "Corporate Development",
] as const;
```

#### 3. Filter Editor Form Component

The form uses `react-hook-form` with `zodResolver`. It renders a two-column grid layout:

- **Left column** has a border-right divider and contains: Posts By (Select), Follower Range (two number inputs), Industries (ChipSelect with `LINKEDIN_INDUSTRIES` + `allowCustom`)
- **Right column** contains: Profile Headline section (two ChipSelects in a 2-col grid for include/exclude), Current Positions section (same pattern), Profile Badges (single ChipSelect with predefined badge options)

Each column has a colored header bar:
- Left: `<Users icon /> Core Filters` with `bg-primary/10 text-primary` styling
- Right: `<Briefcase icon /> Profile Filters` with same styling

The include/exclude pattern uses:
- Green uppercase label "MUST INCLUDE" (`text-emerald-600`)
- Red uppercase label "MUST EXCLUDE" (`text-rose-600`)
- Both use `ChipSelect` with `allowCustom` and relevant suggestion options

The form submits via `form="target-editor-form"` ID, connected to a Save button in the dialog footer.

### Form Data Shape

```typescript
{
    name: string;                    // Rule name (required)
    targetType: "both" | "profiles" | "pages";  // Posts By filter
    minFollowers: number | null;     // Min follower count
    maxFollowers: number | null;     // Max follower count
    industryKeywords: string[];      // Selected industries
    titleKeywords: string[];         // Profile headline must-include terms
    titleNegativeKeywords: string[]; // Profile headline must-exclude terms
    positionKeywords: string[];      // Current position must-include terms
    positionNegativeKeywords: string[]; // Current position must-exclude terms
    badges: string[];                // Selected profile badges/signals
}
```

### Profile Badges Options (predefined, not custom)

```typescript
const BADGE_OPTIONS = [
    { value: 'premium', label: '⭐ Premium Member' },
    { value: 'open_profile', label: '🔓 Open Profile (InMail)' },
    { value: 'open_to_work', label: '🟢 Open to Work' },
    { value: 'hiring', label: '🟣 Hiring' },
    { value: '1st_connection', label: '🤝 1st Connection' },
    { value: '2nd_connection', label: '👥 2nd Connection' },
    { value: '3rd_connection', label: '🌐 3rd+ Connection' },
    { value: 'is_company', label: '🏢 Company Page' },
    { value: 'is_person', label: '👤 Personal Profile' },
];
```

### Dialog Structure

```
DialogContent (max-w-3xl, max-h-[90vh], scrollable body)
├── DialogHeader (border-b, bg-muted/30)
│   ├── Icon (Plus for new, Edit2 for edit)
│   ├── Title: "New Advanced Filter" / "Edit Advanced Filter"
│   └── Description: "Define who your campaigns should target"
├── Body (flex-1, overflow-y-auto, px-6 py-4)
│   ├── Error Alert (if any)
│   └── FilterEditor component
└── DialogFooter (border-t, bg-muted/20)
    ├── Cancel button (outline variant)
    └── Save button (with Loader2 spinner when submitting)
        Text: "Create Rule" (new) / "Save Changes" (edit)
```

### Visual Style

- Compact, information-dense design with small text (text-xs, text-[10px])
- shadcn/ui components throughout
- Section headers use `bg-primary/10 p-2 rounded-md` with icon + bold text
- Sections separated by `border-t border-border/50` dividers
- Include labels: `text-[10px] font-bold text-emerald-600 uppercase tracking-wider`
- Exclude labels: `text-[10px] font-bold text-rose-600 uppercase tracking-wider`
- Field labels: `text-xs font-semibold text-muted-foreground`

### Dependencies Required

- `react-hook-form` with `@hookform/resolvers/zod`
- shadcn/ui: Dialog, Select, Input, Button, Badge, Alert, Form, Card, Table, AlertDialog, Skeleton
- `lucide-react` icons: Plus, Edit2, Trash2, Filter, FileText, Tag, User, Save, ListFilter, Loader2, AlertCircle, AlertTriangle, Users, Briefcase, Building2, MapPin, Info, X, ChevronDown, Check, Search

### Important Notes

- Do NOT add Language or Location fields (those already exist in the target app)
- Industries uses a static `LINKEDIN_INDUSTRIES` constant array (not a live API), presented via `ChipSelect` with `allowCustom` enabled
- Profile Headline and Current Positions both support custom entries via `allowCustom`
- Profile Badges does NOT allow custom entries (fixed list only, set `allowCustom` to false or omit it)
- The form connects to the dialog footer's Save button via `form="target-editor-form"` on the `<form>` element and `type="submit" form="target-editor-form"` on the Save button
- Adapt API endpoints, schema, types, and state management to match your existing project structure

## PROMPT END

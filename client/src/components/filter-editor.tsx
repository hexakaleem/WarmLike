import { useForm } from "react-hook-form";
import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { insertFilterSchema, type InsertFilter } from "@shared/schema";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChipSelect } from "@/components/ui/chip-select";
import { LANGUAGES, COMMON_TITLES, COMMON_POSITIONS } from "@/lib/filter-constants";
import { Briefcase, Users, MapPin, Building2, DollarSign, BadgeCheck } from "lucide-react";

interface FilterEditorProps {
    initialData?: Partial<InsertFilter>;
    onSubmit: (data: InsertFilter) => void;
    isSubmitting?: boolean;
    accountId?: string;
}

export function FilterEditor({ initialData, onSubmit, isSubmitting, accountId }: FilterEditorProps) {
    const form = useForm<InsertFilter>({
        resolver: zodResolver(insertFilterSchema),
        defaultValues: {
            name: "",
            targetType: "both",
            industryKeywords: [],
            minFollowers: null,
            maxFollowers: null,
            authorTitleKeywords: [],
            negativeAuthorTitleKeywords: [],
            authorPositionKeywords: [],
            negativeAuthorPositionKeywords: [],
            badges: [],
            authorLocations: [],
        },
    });

    // Reset form when initialData changes
    useEffect(() => {
        if (initialData) {
            form.reset({
                name: initialData.name || "",
                targetType: initialData.targetType || "both",
                industryKeywords: initialData.industryKeywords || [],
                minFollowers: initialData.minFollowers ?? null,
                maxFollowers: initialData.maxFollowers ?? null,
                authorTitleKeywords: initialData.authorTitleKeywords || [],
                negativeAuthorTitleKeywords: initialData.negativeAuthorTitleKeywords || [],
                authorPositionKeywords: initialData.authorPositionKeywords || [],
                negativeAuthorPositionKeywords: initialData.negativeAuthorPositionKeywords || [],
                badges: initialData.badges || [],
                authorLocations: initialData.authorLocations || [],
            });
        }
    }, [initialData, form]);

    const handleFormSubmit = (data: InsertFilter) => {
        onSubmit(data);
    };

    return (
        <Form {...form}>
            <form
                id="target-editor-form"
                noValidate
                onSubmit={form.handleSubmit(handleFormSubmit, (errors) => {
                    console.error("[Target] Form validation failed:", errors);
                })}
                className="space-y-6 w-full"
            >
                {/* Header: Name */}
                <div className="grid grid-cols-1 gap-4">
                    <FormField
                        control={form.control}
                        name="name"
                        render={({ field }) => (
                            <FormItem className="space-y-1.5">
                                <FormLabel className="text-xs font-semibold text-muted-foreground">
                                    Rule Name <span className="text-red-500">*</span>
                                </FormLabel>
                                <FormControl>
                                    <Input
                                        {...field}
                                        placeholder="e.g., EMEA SaaS Leaders"
                                        className="h-9 text-sm"
                                    />
                                </FormControl>
                                <FormMessage className="text-[10px]" />
                            </FormItem>
                        )}
                    />
                </div>

                {/* Target Type */}
                <div className="space-y-2 pt-3 border-t border-border/50">
                    <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5" /> Target Type
                    </Label>
                    <FormField
                        control={form.control}
                        name="targetType"
                        render={({ field, fieldState }) => (
                            <FormItem className="space-y-1">
                                <FormControl>
                                    <ChipSelect
                                        value={field.value ? [field.value] : []}
                                        onChange={(values) => field.onChange(values[0])}
                                        options={[
                                            { value: "both", label: "Posts + Comments" },
                                            { value: "posts", label: "Only Posts" },
                                            { value: "comments", label: "Only Comments" },
                                        ]}
                                        placeholder="Select..."
                                        searchPlaceholder="Search..."
                                        invalid={!!fieldState.error}
                                    />
                                </FormControl>
                                <FormMessage className="text-[10px]" />
                            </FormItem>
                        )}
                    />
                </div>

                {/* Audience Location */}
                <div className="space-y-2 pt-3 border-t border-border/50">
                    <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5" /> Audience Location
                    </Label>
                    <FormField
                        control={form.control}
                        name="authorLocations"
                        render={({ field, fieldState }) => (
                            <FormItem className="space-y-1">
                                <FormControl>
                                    <ChipSelect
                                        value={field.value || []}
                                        onChange={field.onChange}
                                        options={[]} // This should be populated with location options
                                        placeholder="Select locations..."
                                        searchPlaceholder="Search locations..."
                                        allowCustom
                                        invalid={!!fieldState.error}
                                    />
                                </FormControl>
                                <FormMessage className="text-[10px]" />
                            </FormItem>
                        )}
                    />
                </div>

                {/* Industry Keywords */}
                <div className="space-y-2 pt-3 border-t border-border/50">
                    <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <Building2 className="h-3.5 w-3.5" /> Industry Keywords
                    </Label>
                    <FormField
                        control={form.control}
                        name="industryKeywords"
                        render={({ field, fieldState }) => (
                            <FormItem className="space-y-1">
                                <FormControl>
                                    <ChipSelect
                                        value={field.value || []}
                                        onChange={field.onChange}
                                        options={[]} // This should be populated with industry options
                                        placeholder="Select industries..."
                                        searchPlaceholder="Search industries..."
                                        allowCustom
                                        invalid={!!fieldState.error}
                                    />
                                </FormControl>
                                <FormMessage className="text-[10px]" />
                            </FormItem>
                        )}
                    />
                </div>

                {/* Follower Count */}
                <div className="space-y-2 pt-3 border-t border-border/50">
                    <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5" /> Follower Count
                    </Label>
                    <div className="grid grid-cols-2 gap-4">
                        <FormField
                            control={form.control}
                            name="minFollowers"
                            render={({ field, fieldState }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Min Followers</FormLabel>
                                    <FormControl>
                                        <Input
                                            {...field}
                                            type="number"
                                            placeholder="0"
                                            className="h-9 text-sm"
                                            value={field.value || ""}
                                        />
                                    </FormControl>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="maxFollowers"
                            render={({ field, fieldState }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-[10px] font-bold text-rose-600 uppercase tracking-wider">Max Followers</FormLabel>
                                    <FormControl>
                                        <Input
                                            {...field}
                                            type="number"
                                            placeholder="1000000"
                                            className="h-9 text-sm"
                                            value={field.value || ""}
                                        />
                                    </FormControl>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )}
                        />
                    </div>
                </div>

                {/* Job Title */}
                <div className="space-y-2 pt-3 border-t border-border/50">
                    <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <Briefcase className="h-3.5 w-3.5" /> Profile Headline
                    </Label>
                    <div className="grid grid-cols-2 gap-4">
                        <FormField
                            control={form.control}
                            name="authorTitleKeywords"
                            render={({ field, fieldState }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Must Include</FormLabel>
                                    <ChipSelect
                                        value={field.value || []}
                                        onChange={field.onChange}
                                        options={COMMON_TITLES.map(t => ({ value: t, label: t }))}
                                        placeholder="CEO, Founder..."
                                        searchPlaceholder="Search..."
                                        allowCustom
                                        invalid={!!fieldState.error}
                                    />
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="negativeAuthorTitleKeywords"
                            render={({ field, fieldState }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-[10px] font-bold text-rose-600 uppercase tracking-wider">Must Exclude</FormLabel>
                                    <ChipSelect
                                        value={field.value || []}
                                        onChange={field.onChange}
                                        options={COMMON_TITLES.map(t => ({ value: t, label: t }))}
                                        placeholder="Student, Intern..."
                                        searchPlaceholder="Search..."
                                        allowCustom
                                        invalid={!!fieldState.error}
                                    />
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )}
                        />
                    </div>
                </div>

                {/* Position/Department */}
                <div className="space-y-2 pt-3 border-t border-border/50">
                    <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5" /> Current Positions
                    </Label>
                    <div className="grid grid-cols-2 gap-4">
                        <FormField
                            control={form.control}
                            name="authorPositionKeywords"
                            render={({ field, fieldState }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Must Include</FormLabel>
                                    <ChipSelect
                                        value={field.value || []}
                                        onChange={field.onChange}
                                        options={COMMON_POSITIONS.map(p => ({ value: p, label: p }))}
                                        placeholder="Sales, Marketing..."
                                        searchPlaceholder="Search..."
                                        allowCustom
                                        invalid={!!fieldState.error}
                                    />
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="negativeAuthorPositionKeywords"
                            render={({ field, fieldState }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-[10px] font-bold text-rose-600 uppercase tracking-wider">Must Exclude</FormLabel>
                                    <ChipSelect
                                        value={field.value || []}
                                        onChange={field.onChange}
                                        options={COMMON_POSITIONS.map(p => ({ value: p, label: p }))}
                                        placeholder="Entry Level..."
                                        searchPlaceholder="Search..."
                                        allowCustom
                                        invalid={!!fieldState.error}
                                    />
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )}
                        />
                    </div>
                </div>

                {/* Badges */}
                <div className="space-y-2 pt-3 border-t border-border/50">
                    <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <BadgeCheck className="h-3.5 w-3.5" /> Badges
                    </Label>
                    <FormField
                        control={form.control}
                        name="badges"
                        render={({ field, fieldState }) => (
                            <FormItem className="space-y-1">
                                <FormControl>
                                    <ChipSelect
                                        value={field.value || []}
                                        onChange={field.onChange}
                                        options={[
                                            { value: "verified", label: "Verified" },
                                            { value: "influencer", label: "Influencer" },
                                        ]}
                                        placeholder="Select badges..."
                                        searchPlaceholder="Search badges..."
                                        invalid={!!fieldState.error}
                                    />
                                </FormControl>
                                <FormMessage className="text-[10px]" />
                            </FormItem>
                        )}
                    />
                </div>
            </form>
        </Form>
    );
}

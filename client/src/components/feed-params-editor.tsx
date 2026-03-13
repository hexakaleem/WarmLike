import { useFormContext } from "react-hook-form";
import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { TagInput } from "@/components/ui/tag-input";
import { Badge } from "@/components/ui/badge";
import { Filter, Eye, Plus, X, AlertCircle, HelpCircle, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { validateBooleanQuery } from "@/lib/boolean-parser";
import { constructBooleanQueryFromParams } from "@shared/linkedin-utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

interface FeedParamsEditorProps {
    className?: string;
}

// Compact toggle component for consistent AND/OR switches
function LogicToggle({ 
    value, 
    onChange, 
    size = 'sm' 
}: { 
    value: 'AND' | 'OR'; 
    onChange: (val: 'AND' | 'OR') => void;
    size?: 'sm' | 'xs';
}) {
    const isAnd = value === 'AND';
    return (
        <div className={cn(
            "inline-flex rounded-md border border-gray-200 bg-gray-50 p-0.5",
            size === 'xs' ? "text-[10px]" : "text-xs"
        )}>
            <button
                type="button"
                onClick={() => onChange('OR')}
                className={cn(
                    "px-2 py-0.5 rounded font-medium transition-all",
                    !isAnd ? "bg-white text-blue-600 shadow-sm" : "text-gray-500 hover:text-gray-700"
                )}
            >
                OR
            </button>
            <button
                type="button"
                onClick={() => onChange('AND')}
                className={cn(
                    "px-2 py-0.5 rounded font-medium transition-all",
                    isAnd ? "bg-white text-blue-600 shadow-sm" : "text-gray-500 hover:text-gray-700"
                )}
            >
                AND
            </button>
        </div>
    );
}

export function FeedParamsEditor({ className }: FeedParamsEditorProps) {
    const form = useFormContext();
    const [validationError, setValidationError] = useState<string | null>(null);
    const [expandedGroups, setExpandedGroups] = useState<Set<number>>(new Set([0]));

    // Watch structured fields
    const keywordsArray = form.watch('searchParams.keywordsArray') || [];
    const keywordsLogic = form.watch('searchParams.keywordsLogic') || 'OR';
    const groupsLogic = form.watch('searchParams.groupsLogic') || 'OR';
    const negativeKeywords = form.watch('searchParams.negativeKeywords') || [];
    const keywordGroups = form.watch('searchParams.keywordGroups');
    const negativeLogic = form.watch('searchParams.negativeLogic') || 'AND';

    const generateBooleanQuery = () => {
        return constructBooleanQueryFromParams({
            keywordsArray,
            keywordsLogic,
            keywordGroups,
            groupsLogic,
            negativeKeywords,
            negativeLogic
        });
    };

    const booleanQuery = generateBooleanQuery();

    const updateBooleanQuery = () => {
        const query = generateBooleanQuery();
        const validation = validateBooleanQuery(query);
        if (validation.valid) {
            form.setValue('searchParams.booleanQuery', query);
            setValidationError(null);
        } else {
            setValidationError(validation.error || 'Invalid query syntax');
        }
    };

    const currentGroups = keywordGroups?.length > 0 
        ? keywordGroups 
        : [{ keywords: keywordsArray, logic: keywordsLogic, exclude: [], excludeLogic: 'AND' }];

    const toggleGroup = (index: number) => {
        const newExpanded = new Set(expandedGroups);
        if (newExpanded.has(index)) {
            newExpanded.delete(index);
        } else {
            newExpanded.add(index);
        }
        setExpandedGroups(newExpanded);
    };

    const totalKeywords = currentGroups.reduce((sum: number, g: any) => sum + (g.keywords?.length || 0), 0);

    return (
        <TooltipProvider>
            <div className={cn("space-y-3", className)}>
                {/* Compact Header with Query Preview */}
                <div className="flex items-start gap-3 p-3 bg-gradient-to-r from-gray-50 to-white border rounded-lg">
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5">
                            <Eye className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                            <span className="text-xs font-medium text-gray-700">Generated Query</span>
                            {booleanQuery && (
                                <Badge 
                                    variant={validationError ? "destructive" : "secondary"} 
                                    className="text-[10px] h-4 px-1.5"
                                >
                                    {validationError ? "Invalid" : `${booleanQuery.length} chars`}
                                </Badge>
                            )}
                        </div>
                        <div className="px-2.5 py-1.5 rounded text-[11px] font-mono leading-relaxed max-h-[60px] overflow-y-auto bg-[#8c8c8c] text-[#ffffff]">
                            {booleanQuery || <span className="italic text-[#ffffff]">Add keywords into keyword groups below...</span>}
                        </div>
                        {validationError && (
                            <div className="flex items-center gap-1 mt-1.5 text-[10px] text-red-600">
                                <AlertCircle className="h-3 w-3" />
                                {validationError}
                            </div>
                        )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                        <div className="text-[10px] text-gray-500">Groups logic</div>
                        <LogicToggle
                            value={groupsLogic}
                            onChange={(val) => {
                                form.setValue('searchParams.groupsLogic', val);
                                updateBooleanQuery();
                            }}
                            size="xs"
                        />
                    </div>
                </div>

                {/* Keyword Groups - Compact Cards */}
                <div className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-gray-700">Keyword Groups</span>
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 font-normal">
                                {currentGroups.length} {currentGroups.length === 1 ? 'group' : 'groups'} · {totalKeywords} keywords
                            </Badge>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                const groups = (keywordGroups || []).slice();
                                groups.push({ keywords: [], logic: 'OR', exclude: [], excludeLogic: 'AND' });
                                form.setValue('searchParams.keywordGroups', groups);
                                const newExpanded = new Set(Array.from(expandedGroups));
                                newExpanded.add(groups.length - 1);
                                setExpandedGroups(newExpanded);
                            }}
                            className="text-[10px] text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1"
                        >
                            <Plus className="h-3 w-3" />
                            Add Group
                        </button>
                    </div>

                    <div className="space-y-1.5">
                        {currentGroups.map((group: any, index: number) => {
                            const isExpanded = expandedGroups.has(index);
                            const keywordCount = group.keywords?.length || 0;
                            const excludeCount = group.exclude?.length || 0;
                            
                            return (
                                <Collapsible key={index} open={isExpanded} onOpenChange={() => toggleGroup(index)}>
                                    <div className={cn(
                                        "border rounded-lg transition-all",
                                        isExpanded ? "bg-white shadow-sm" : "bg-gray-50/50 hover:bg-gray-50"
                                    )}>
                                        {/* Group Header - Always Visible */}
                                        <CollapsibleTrigger asChild>
                                            <div className="flex items-center gap-2 px-3 py-2 cursor-pointer">
                                                <div className={cn(
                                                    "h-5 w-5 rounded text-[10px] font-semibold flex items-center justify-center shrink-0",
                                                    isExpanded ? "bg-blue-100 text-blue-700" : "bg-gray-100 text-gray-600"
                                                )}>
                                                    {index + 1}
                                                </div>
                                                
                                                <div className="flex-1 min-w-0 flex items-center gap-2">
                                                    {keywordCount > 0 ? (
                                                        <div className="flex flex-wrap gap-1 max-w-full overflow-hidden">
                                                            {group.keywords.slice(0, 3).map((kw: string, i: number) => (
                                                                <Badge key={i} variant="secondary" className="text-[10px] h-4 px-1.5 truncate max-w-[100px]">
                                                                    {kw}
                                                                </Badge>
                                                            ))}
                                                            {keywordCount > 3 && (
                                                                <Badge variant="outline" className="text-[10px] h-4 px-1.5">
                                                                    +{keywordCount - 3}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <span className="text-[11px] text-gray-400 italic">No keywords</span>
                                                    )}
                                                </div>

                                                <div className="flex items-center gap-2 shrink-0">
                                                    {keywordCount > 0 && (
                                                        <Badge variant="outline" className="text-[9px] h-4 px-1 font-normal text-gray-500">
                                                            {group.logic || 'OR'}
                                                        </Badge>
                                                    )}
                                                    {excludeCount > 0 && (
                                                        <Badge variant="outline" className="text-[9px] h-4 px-1 border-red-200 text-red-500">
                                                            -{excludeCount} {(group as any)?.excludeLogic || 'AND'}
                                                        </Badge>
                                                    )}
                                                    {index > 0 && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                const groups = (keywordGroups || []).slice();
                                                                groups.splice(index, 1);
                                                                form.setValue('searchParams.keywordGroups', groups);
                                                                updateBooleanQuery();
                                                            }}
                                                            className="h-5 w-5 flex items-center justify-center rounded hover:bg-red-50 text-gray-400 hover:text-red-500"
                                                        >
                                                            <X className="h-3 w-3" />
                                                        </button>
                                                    )}
                                                    {isExpanded ? (
                                                        <ChevronUp className="h-3.5 w-3.5 text-gray-400" />
                                                    ) : (
                                                        <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
                                                    )}
                                                </div>
                                            </div>
                                        </CollapsibleTrigger>

                                        {/* Group Content - Expandable */}
                                        <CollapsibleContent>
                                            <div className="px-3 pb-3 pt-2 space-y-4 border-t border-gray-100">
                                                {/* Include Keywords Section */}
                                                <div>
                                                    <div className="flex items-center justify-between mb-1.5">
                                                        <label className="text-[10px] font-medium text-gray-600">Include keywords</label>
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="text-[9px] text-gray-400">Match:</span>
                                                            <LogicToggle
                                                                value={group.logic || 'OR'}
                                                                onChange={(val) => {
                                                                    const groups = (keywordGroups || []).slice() as any[];
                                                                    if (!groups.length) {
                                                                        groups.push({ ...group, logic: val });
                                                                    } else {
                                                                        groups[index] = { ...groups[index], logic: val };
                                                                    }
                                                                    form.setValue('searchParams.keywordGroups', groups);
                                                                    updateBooleanQuery();
                                                                }}
                                                                size="xs"
                                                            />
                                                        </div>
                                                    </div>
                                                    <TagInput
                                                        value={group.keywords || []}
                                                        onChange={(val) => {
                                                            const groups = (keywordGroups || []).slice();
                                                            if (!groups.length) {
                                                                groups.push({ ...group, keywords: val });
                                                            } else {
                                                                groups[index] = { ...groups[index], keywords: val };
                                                            }
                                                            form.setValue('searchParams.keywordGroups', groups);
                                                            updateBooleanQuery();
                                                        }}
                                                        placeholder='Type keyword and press Enter (use "quotes" for phrases)'
                                                        className="h-8 text-xs"
                                                    />
                                                </div>

                                                {/* Exclude Keywords Section */}
                                                <div className="pt-2 border-t border-gray-100">
                                                    <div className="flex items-center justify-between mb-1.5">
                                                        <label className="text-[10px] font-medium text-gray-600 flex items-center gap-1">
                                                            <Filter className="h-2.5 w-2.5 text-red-500" />
                                                            Exclude from group
                                                        </label>
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="text-[9px] text-gray-400">Match:</span>
                                                            <LogicToggle
                                                                value={(group as any)?.excludeLogic || 'AND'}
                                                                onChange={(val) => {
                                                                    const groups = (keywordGroups || []).slice() as any[];
                                                                    if (!groups.length) {
                                                                        groups.push({ ...group, excludeLogic: val });
                                                                    } else {
                                                                        groups[index] = { ...(groups[index] || {}), excludeLogic: val };
                                                                    }
                                                                    form.setValue('searchParams.keywordGroups', groups);
                                                                    updateBooleanQuery();
                                                                }}
                                                                size="xs"
                                                            />
                                                        </div>
                                                    </div>
                                                    <TagInput
                                                        value={group.exclude || []}
                                                        onChange={(val) => {
                                                            const groups = (keywordGroups || []).slice();
                                                            if (!groups.length) {
                                                                groups.push({ ...group, exclude: val });
                                                            } else {
                                                                groups[index] = { ...groups[index], exclude: val };
                                                            }
                                                            form.setValue('searchParams.keywordGroups', groups);
                                                            updateBooleanQuery();
                                                        }}
                                                        placeholder="Terms to exclude"
                                                        className="h-8 text-xs border-red-100 focus-within:border-red-200"
                                                    />
                                                </div>
                                            </div>
                                        </CollapsibleContent>
                                    </div>
                                </Collapsible>
                            );
                        })}
                    </div>
                </div>

                {/* Global Exclusions - Inline */}
                <div className="flex items-center gap-3 p-2.5 bg-red-50/50 border border-red-100 rounded-lg">
                    <div className="flex items-center gap-1.5 shrink-0">
                        <Filter className="h-3.5 w-3.5 text-red-500" />
                        <span className="text-[11px] font-medium text-red-700">Global Exclude</span>
                        <Tooltip>
                            <TooltipTrigger>
                                <HelpCircle className="h-3 w-3 text-red-300" />
                            </TooltipTrigger>
                            <TooltipContent side="top" className="max-w-[200px]">
                                <p className="text-[11px]">These terms are excluded from ALL groups (NOT operator)</p>
                            </TooltipContent>
                        </Tooltip>
                    </div>
                    <div className="flex-1">
                        <TagInput
                            value={negativeKeywords}
                            onChange={(val) => {
                                form.setValue('searchParams.negativeKeywords', val);
                                updateBooleanQuery();
                            }}
                            placeholder="Add terms to exclude globally..."
                            className="h-7 text-xs bg-white border-red-200"
                        />
                    </div>
                </div>
            </div>
        </TooltipProvider>
    );
}

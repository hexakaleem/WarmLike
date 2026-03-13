import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useSubscription } from "@/hooks/use-subscription";
import { UpgradeGate } from "@/components/upgrade-gate";
import { PricingModal } from "@/components/pricing-modal";
import { type Filter as FilterType, type InsertFilter } from "@shared/schema";
import { Plus, Trash2, Edit2, Filter, FileText, Tag, User, Save, ListFilter, Loader2, AlertCircle, AlertTriangle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { FilterEditor } from "@/components/filter-editor";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";

const DEFAULT_FORM_VALUES = {
    name: "",
    language: "en",
    keywords: [],
    negativeKeywords: [],
    authorLocations: [],
    targetType: "both",
    industryKeywords: [],
    minFollowers: null,
    maxFollowers: null,
    titleKeywords: [],
    titleNegativeKeywords: [],
    positionKeywords: [],
    positionNegativeKeywords: [],
    badges: [],
} as any;

export default function Targets() {
    const { toast } = useToast();
    const [editingId, setEditingId] = useState<string | null>(null);
    const [showPricingModal, setShowPricingModal] = useState(false);
    const [templateToDelete, setTemplateToDelete] = useState<FilterType | null>(null);
    const [formError, setFormError] = useState<string | null>(null);
    const { isActive } = useSubscription();

    const { data: templates, isLoading } = useQuery<FilterType[]>({
        queryKey: ["/api/filters"],
    });

    const createMutation = useMutation({
        mutationFn: (data: any) =>
            apiRequest("POST", "/api/filters", data),
        onSuccess: () => {
            // Unmount/Close before triggering refetch to avoid race conditions
            handleClose();
            queryClient.invalidateQueries({ queryKey: ["/api/filters"] });
            toast({
                title: "Advanced filter created",
                description: "Your advanced filters have been saved successfully."
            });
        },
        onError: (error: any) => {
            setFormError(error.message || "Failed to create target");
            toast({
                variant: "destructive",
                title: "Failed to create target",
                description: error.message,
            });
        },
    });

    const updateMutation = useMutation({
        mutationFn: ({ id, data }: { id: string; data: Partial<any> }) =>
            apiRequest("PATCH", `/api/filters/${id}`, data),
        onSuccess: () => {
            handleClose();
            queryClient.invalidateQueries({ queryKey: ["/api/filters"] });
            toast({
                title: "Advanced filter updated",
                description: "Your changes have been saved successfully."
            });
        },
        onError: (error: any) => {
            setFormError(error.message || "Failed to update target");
            toast({
                variant: "destructive",
                title: "Failed to update target",
                description: error.message,
            });
        },
    });

    const deleteMutation = useMutation({
        mutationFn: async (id: string) => {
            const response = await apiRequest("DELETE", `/api/filters/${id}`);
            return await response.json();
        },
        onSuccess: (data: any) => {
            queryClient.invalidateQueries({ queryKey: ["/api/filters"] });
            queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
            setTemplateToDelete(null);
            if (data.pausedCampaigns && data.pausedCampaigns.length > 0) {
                toast({
                    title: "Advanced filter deleted",
                    description: `${data.pausedCampaigns.length} campaign(s) have been paused: ${data.pausedCampaigns.slice(0, 3).join(", ")}${data.pausedCampaigns.length > 3 ? "..." : ""}`,
                });
            } else {
                toast({ title: "Advanced filter deleted" });
            }
        },
        onError: (error: any) => {
            setTemplateToDelete(null);
            toast({
                variant: "destructive",
                title: "Failed to delete target",
                description: error.message,
            });
        },
    });

    const handleSubmit = (data: InsertFilter) => {
        console.log("[Target] Form submitted with data:", data);

        if (!isActive) {
            setShowPricingModal(true);
            return;
        }

        setFormError(null);
        // ... (existing validation)

        if (editingId && editingId !== "new") {
            updateMutation.mutate({ id: editingId, data });
        } else {
            createMutation.mutate(data);
        }
    };

    const startNew = () => {
        setEditingId("new");
        setFormError(null);
    };

    const startEdit = (template: FilterType) => {
        setEditingId(template.id);
        setFormError(null);
    };

    const handleClose = () => {
        setEditingId(null);
        setFormError(null);
    };

    const isSubmitting = createMutation.isPending || updateMutation.isPending;
    const currentTemplate = editingId && editingId !== "new"
        ? templates?.find((t: FilterType) => t.id === editingId)
        : null;

    const totalTemplates = templates?.length || 0;
    const totalKeywords = templates?.reduce((acc: number, t: FilterType) => acc + (t.authorTitleKeywords?.length || 0) + (t.authorPositionKeywords?.length || 0), 0) || 0;
    const totalNegativeKeywords = templates?.reduce((acc: number, t: FilterType) => acc + (t.negativeAuthorTitleKeywords?.length || 0) + (t.negativeAuthorPositionKeywords?.length || 0), 0) || 0;
    const totalFilteredAuthors = templates?.reduce((acc: number, t: FilterType) =>
        acc +
        (t.authorLocations?.length || 0) +
        (t.industryKeywords?.length || 0) +
        (t.authorTitleKeywords?.length || 0) +
        (t.authorPositionKeywords?.length || 0) +
        (t.badges?.length || 0), 0) || 0;

    return (
        <div className="p-4 lg:p-6 space-y-4">
            {!isActive && (
                <UpgradeGate
                    feature="Advanced Filtering"
                    description="Define high-precision targeting rules for your campaigns. Upgrade to activate these filters and maximize your lead quality."
                    variant="banner"
                />
            )}
            {/* Summary Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-blue-500/10">
                                <FileText className="h-4 w-4 text-blue-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Advanced Filters</p>
                                <p className="text-lg font-bold">{totalTemplates}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-purple-500/10">
                                <Tag className="h-4 w-4 text-purple-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Keywords</p>
                                <p className="text-lg font-bold">{totalKeywords + totalNegativeKeywords}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-orange-500/10">
                                <User className="h-4 w-4 text-orange-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Signals</p>
                                <p className="text-lg font-bold">{totalFilteredAuthors}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-emerald-500/10">
                                <Filter className="h-4 w-4 text-emerald-600" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Active</p>
                                <p className="text-lg font-bold">{totalTemplates}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-2">
                <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded bg-primary/10 flex items-center justify-center">
                        <ListFilter className="h-4 w-4 text-primary" />
                    </div>
                    <h2 className="text-sm font-semibold">Advanced Filters</h2>
                </div>
                <Button
                    size="sm"
                    onClick={startNew}
                    className="text-xs h-8"
                    data-testid="button-create-target"
                    disabled={!!editingId}
                >
                    <Plus className="h-3.5 w-3.5 mr-1.5" />
                    New Rule
                </Button>
            </div>

            {/* Centered Modal Dialog */}
            <Dialog open={!!editingId} onOpenChange={(open) => !open && handleClose()}>
                <DialogContent className="max-w-3xl p-0 flex flex-col max-h-[90vh] overflow-hidden border shadow-lg">
                    <DialogHeader className="px-6 py-4 border-b bg-muted/30 shrink-0">
                        <div className="flex items-center gap-3">
                            <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
                                {editingId === "new" ? <Plus className="h-5 w-5 text-primary" /> : <Edit2 className="h-5 w-5 text-primary" />}
                            </div>
                            <div>
                                <DialogTitle className="text-base font-semibold">
                                    {editingId === "new" ? "New Advanced Filter" : "Edit Advanced Filter"}
                                </DialogTitle>
                                <DialogDescription className="text-xs text-muted-foreground">
                                    {editingId === "new" ? "Define who your campaigns should target" : currentTemplate?.name}
                                </DialogDescription>
                            </div>
                        </div>
                    </DialogHeader>

                    <div className="flex-1 overflow-y-auto px-6 py-4">
                        {formError && (
                            <Alert variant="destructive" className="mb-4">
                                <AlertCircle className="h-4 w-4" />
                                <AlertDescription className="text-xs">{formError}</AlertDescription>
                            </Alert>
                        )}

                        <FilterEditor
                            initialData={editingId === "new" ? DEFAULT_FORM_VALUES : currentTemplate || DEFAULT_FORM_VALUES}
                            onSubmit={handleSubmit}
                            isSubmitting={isSubmitting}
                        />
                    </div>

                    <DialogFooter className="px-6 py-4 border-t bg-muted/20 shrink-0 flex items-center justify-end gap-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={handleClose}
                            disabled={isSubmitting}
                            data-testid="button-cancel-filter"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            form="target-editor-form"
                            className="h-9 px-4 text-xs"
                            disabled={createMutation.isPending || updateMutation.isPending}
                            data-testid="button-save-filter"
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                    Saving...
                                </>
                            ) : (
                                <>
                                    <Save className="h-4 w-4 mr-2" />
                                    {editingId === "new" ? "Create Rule" : "Save Changes"}
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {isLoading ? (
                <div className="p-4">
                    <Skeleton className="h-24 w-full" />
                </div>
            ) : !templates || templates.length === 0 ? (
                <Card className="border-dashed border shadow-sm">
                    <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                        <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-4">
                            <Filter className="h-6 w-6 text-muted-foreground" />
                        </div>
                        <h3 className="text-sm font-medium mb-1">
                            No Advanced Filters Yet
                        </h3>
                        <p className="text-xs text-muted-foreground max-w-[280px] mb-4">
                            Defining advanced filters helps your campaign find the right posts and profiles to engage with.
                        </p>
                        <Button size="sm" onClick={startNew} className="text-xs" data-testid="button-create-first-target">
                            <Plus className="h-3.5 w-3.5 mr-1.5" />
                            Create Your First Rule
                        </Button>
                    </CardContent>
                </Card>
            ) : (
                <Card className="border shadow-sm">
                    <CardContent className="p-0">
                        <Table>
                            <TableHeader className="bg-muted/50">
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="text-xs h-9 h-10 pl-4 font-semibold text-muted-foreground uppercase tracking-wider border-b">Rule Name</TableHead>
                                    <TableHead className="text-xs h-9">Language</TableHead>
                                    <TableHead className="text-xs h-9">Keywords</TableHead>
                                    <TableHead className="text-xs h-9">Exclusions</TableHead>
                                    <TableHead className="text-xs h-9 text-right pr-4">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {templates.map((template) => (
                                    <TableRow
                                        key={template.id}
                                        className="group text-sm hover:bg-muted/40 even:bg-muted/10 transition-colors cursor-pointer"
                                        data-testid={`row-target-${template.id}`}
                                        onClick={() => startEdit(template)}
                                    >
                                        <TableCell className="py-3 pl-4">
                                            <div className="flex items-center gap-3">
                                                <div className="h-8 w-8 rounded bg-muted flex items-center justify-center group-hover:bg-primary/5 transition-colors">
                                                    <Filter className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
                                                </div>
                                                <div>
                                                    <p className="font-medium text-xs">{template.name}</p>
                                                    <p className="text-[10px] text-muted-foreground uppercase tracking-widest mt-0.5">
                                                        {template.targetType === 'profiles' ? 'Profile' : template.targetType === 'pages' ? 'Page' : 'All'}
                                                        {template.authorLocations?.length ? ` â€¢ ${template.authorLocations.length} Loc` : ''}
                                                    </p>
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex flex-wrap gap-1">
                                                {[...(template.authorTitleKeywords || []), ...(template.authorPositionKeywords || [])].slice(0, 2).map((kw, i) => (
                                                    <Badge key={i} variant="secondary" className="text-[10px] px-1 py-0 h-4 font-normal">
                                                        {kw}
                                                    </Badge>
                                                ))}
                                                {([...(template.authorTitleKeywords || []), ...(template.authorPositionKeywords || [])].length > 2 && (
                                                    <span className="text-[10px] text-muted-foreground">+{[...(template.authorTitleKeywords || []), ...(template.authorPositionKeywords || [])].length - 2}</span>
                                                ))}
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            {([...(template.negativeAuthorTitleKeywords || []), ...(template.negativeAuthorPositionKeywords || [])].length > 0 ? (
                                                <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 border-red-200 text-red-600 bg-red-50/20 font-normal">
                                                    {[...(template.negativeAuthorTitleKeywords || []), ...(template.negativeAuthorPositionKeywords || [])].length} Excluded
                                                </Badge>
                                            ) : <span className="text-xs text-muted-foreground">-</span>)}
                                        </TableCell>
                                        <TableCell className="pr-4 text-right">
                                            <div className="flex items-center justify-end gap-1">
                                                <Button
                                                    size="icon"
                                                    variant="ghost"
                                                    className="h-7 w-7"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        startEdit(template);
                                                    }}
                                                >
                                                    <Edit2 className="h-3 w-3" />
                                                </Button>
                                                <Button
                                                    size="icon"
                                                    variant="ghost"
                                                    className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setTemplateToDelete(template);
                                                    }}
                                                    disabled={deleteMutation.isPending}
                                                >
                                                    <Trash2 className="h-3 w-3" />
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {/* Delete Confirmation Dialog */}
            <AlertDialog open={!!templateToDelete} onOpenChange={(open) => !open && setTemplateToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="h-5 w-5 text-amber-500" />
                            Delete Advanced Filter?
                        </AlertDialogTitle>
                        <AlertDialogDescription className="space-y-2">
                            <p>Are you sure you want to delete <strong>"{templateToDelete?.name}"</strong>?</p>
                            <p className="text-amber-600 font-medium">
                                âš ï¸ Any campaigns using this rule will be <strong>paused</strong> and their filter will be removed.
                            </p>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            onClick={() => templateToDelete && deleteMutation.mutate(templateToDelete.id)}
                            disabled={deleteMutation.isPending}
                        >
                            {deleteMutation.isPending ? "Deleting..." : "Delete Rule"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            {showPricingModal && (
                <PricingModal
                    isOpen={showPricingModal}
                    onOpenChange={setShowPricingModal}
                    featureName="Advanced Filtering"
                    description="Define high-precision targeting rules for your campaigns. Upgrade to activate these filters and maximize your lead quality."
                />
            )}
        </div>
    );
}

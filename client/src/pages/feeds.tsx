import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useSubscription } from "@/hooks/use-subscription";
import { UpgradeGate } from "@/components/upgrade-gate";
import { PricingModal } from "@/components/pricing-modal";
import { type Feed, type InsertFeed, insertFeedSchema } from "@shared/schema";
import { Plus, Trash2, Edit2, Link2, ExternalLink, List, Tag, Save, Loader2, AlertCircle, AlertTriangle, Rss, Search, Info } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useForm, FormProvider, useFormContext } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormField, FormItem, FormLabel, FormControl, FormMessage, FormDescription } from "@/components/ui/form";
import { FeedParamsEditor } from "@/components/feed-params-editor";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { parseLinkedInSearchUrl, constructBooleanQueryFromParams } from "@shared/linkedin-utils";

function BooleanQueryDisplay() {
    const form = useFormContext();
    const keywordsArray = form.watch('searchParams.keywordsArray') || [];
    const keywordsLogic = form.watch('searchParams.keywordsLogic') || 'OR';
    const groupsLogic = form.watch('searchParams.groupsLogic') || 'OR';
    const negativeKeywords = form.watch('searchParams.negativeKeywords') || [];
    const keywordGroups = form.watch('searchParams.keywordGroups');
    const negativeLogic = form.watch('searchParams.negativeLogic') || 'AND';

    const booleanQuery = constructBooleanQueryFromParams({
        keywordsArray,
        keywordsLogic,
        keywordGroups,
        groupsLogic,
        negativeKeywords,
        negativeLogic
    });

    return (
        <div className="px-2.5 py-1.5 rounded text-[11px] font-mono leading-relaxed max-h-[60px] overflow-y-auto bg-[#8c8c8c] text-[#ffffff]">
            {booleanQuery || <span className="italic text-[#ffffff]">Your LinkedIn post search's boolean expression</span>}
        </div>
    );
}

export default function Feeds() {
    const { toast } = useToast();
    const [editingId, setEditingId] = useState<string | null>(null);
    const [showPricingModal, setShowPricingModal] = useState(false);
    const [feedToDelete, setFeedToDelete] = useState<Feed | null>(null);
    const [formError, setFormError] = useState<string | null>(null);
    const { isActive } = useSubscription();

    const form = useForm<InsertFeed>({
        resolver: zodResolver(insertFeedSchema),
        defaultValues: {
            name: "",
            url: "",
            searchParams: {
                keywordsArray: [],
                keywordsLogic: "OR",
                datePosted: "past-24h",
                sortBy: "date",
                language: "all"
            }
        }
    });

    // Watch for URL changes to auto-extract parameters
    const watchedUrl = form.watch("url");

    useEffect(() => {
        if (!watchedUrl || !watchedUrl.includes("linkedin.com/search")) return;

        // Clean the URL before processing
        const cleanUrl = watchedUrl.replace(/&/g, '&').replace(/&#x2F;/g, '/');
        if (cleanUrl !== watchedUrl) {
            form.setValue('url', cleanUrl);
            return;
        }

        try {
            const extractedParams = parseLinkedInSearchUrl(watchedUrl);
            const query = extractedParams.booleanQuery || extractedParams.keywords;

            if (query) {
                const currentParams = (form.getValues("searchParams") as any) || {};

                // Smart extraction into structured fields
                let keywordsArray: string[] = [];
                let logic: 'AND' | 'OR' = 'OR';

                if (query.includes(' AND ') && !query.includes(' OR ')) {
                    keywordsArray = query.split(' AND ').map(k => k.trim().replace(/^"|"$/g, ''));
                    logic = 'AND';
                } else if (query.includes(' OR ') && !query.includes(' AND ')) {
                    keywordsArray = query.split(' OR ').map(k => k.trim().replace(/^"|"$/g, ''));
                    logic = 'OR';
                } else {
                    // Fallback: split by space or comma, filtering out common operators if present as lone words
                    keywordsArray = query.split(/[ ,]+/).filter(k => k.length > 0 && !['AND', 'OR', 'NOT'].includes(k));
                }

                form.setValue("searchParams", {
                    ...currentParams,
                    keywordsArray,
                    keywordsLogic: logic,
                    datePosted: (extractedParams.datePosted as string)?.replace(/"/g, '') || currentParams.datePosted,
                    sortBy: (extractedParams.sortBy as string)?.replace(/"/g, '') || currentParams.sortBy,
                    language: extractedParams.language || currentParams.language,
                } as any);

                toast({
                    title: "Search parameters extracted",
                    description: `We've extracted ${keywordsArray.length} keywords with ${logic} logic.`,
                });
            }
        } catch (error) {
            console.error("Error auto-extracting from URL:", error);
        }

    }, [watchedUrl]);


    const { data: feeds, isLoading } = useQuery<Feed[]>({
        queryKey: ["/api/feeds"],
    });

    const createMutation = useMutation({
        mutationFn: (data: InsertFeed) =>
            apiRequest("POST", "/api/feeds", data).then(res => res.json()),
        onSuccess: () => {
            handleClose();
            queryClient.invalidateQueries({ queryKey: ["/api/feeds"] });
            toast({
                title: "Post feed created",
                description: "Your post feed has been saved successfully."
            });
        },
        onError: (error: any) => {
            setFormError(error.message || "Failed to create feed");
        },
    });

    const updateMutation = useMutation({
        mutationFn: ({ id, data }: { id: string; data: Partial<InsertFeed> }) =>
            apiRequest("PATCH", `/api/feeds/${id}`, data).then(res => res.json()),
        onSuccess: () => {
            handleClose();
            queryClient.invalidateQueries({ queryKey: ["/api/feeds"] });
            toast({
                title: "Post feed updated",
                description: "Your changes have been saved successfully."
            });
        },
        onError: (error: any) => {
            setFormError(error.message || "Failed to update feed");
        },
    });

    const deleteMutation = useMutation({
        mutationFn: async (id: string) => {
            await apiRequest("DELETE", `/api/feeds/${id}`);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["/api/feeds"] });
            queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
            setFeedToDelete(null);
            toast({ title: "Post feed deleted" });
        },
        onError: (error: any) => {
            setFeedToDelete(null);
            toast({
                variant: "destructive",
                title: "Failed to delete feed",
                description: error.message,
            });
        },
    });

    const onFormSubmit = (data: InsertFeed) => {
        console.log("[Feed] Form submitted with data:", data);

        // Sanitize URL before saving
        if (data.url) {
            data.url = data.url.replace(/&/g, '&').replace(/&#x2F;/g, '/');
        }

        // Check if user is active or has reached limits
        // For feeds, we allow creation but gate use in campaigns later, 
        // but let's follow the user's feedback and gate creation too if it feels broken.
        // Actually, let's keep it open for creation as per original "soft gate" plan, 
        // but if they click "Save" and we want to show pricing, we do it here.
        if (!isActive) {
            setShowPricingModal(true);
            return;
        }

        // Note: The booleanQuery will be generated server-side from structured parameters
        // We don't need to set it here - the server will ignore any frontend-provided value
        // and regenerate it from the structured fields for security

        setFormError(null);
        if (editingId && editingId !== "new") {
            updateMutation.mutate({ id: editingId, data });
        } else {
            createMutation.mutate(data);
        }
    };

    const startNew = () => {
        setEditingId("new");
        form.reset({
            name: "",
            url: "",
            searchParams: {
                keywordsArray: [],
                keywordsLogic: "OR",
                datePosted: "past-24h",
                sortBy: "date",
                language: "all"
            }
        });
        setFormError(null);
    };

    const startEdit = (feed: Feed) => {
        setEditingId(feed.id);
        form.reset({
            name: feed.name,
            url: feed.url || "",
            searchParams: (feed.searchParams as any) || undefined
        });
        setFormError(null);
    };

    const handleClose = () => {
        setEditingId(null);
        setFormError(null);
    };

    const isSubmitting = createMutation.isPending || updateMutation.isPending;

    return (
        <div className="p-4 lg:p-6 space-y-4">
            {!isActive && (
                <UpgradeGate
                    feature="Post Feeds"
                    description="Configure how you target content on LinkedIn. Upgrade to use these feeds in active automation campaigns."
                    variant="banner"
                />
            )}
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded bg-primary/10 flex items-center justify-center">
                        <Rss className="h-4 w-4 text-primary" />
                    </div>
                    <h2 className="text-sm font-semibold">Post Feeds</h2>
                </div>
                <Button
                    size="sm"
                    onClick={startNew}
                    className="text-xs h-8"
                    disabled={!!editingId}
                >
                    <Plus className="h-3.5 w-3.5 mr-1.5" />
                    New Feed
                </Button>
            </div>
            {/* Main Content */}
            {isLoading ? (
                <div className="space-y-3">
                    <Skeleton className="h-20 w-full" />
                    <Skeleton className="h-20 w-full" />
                    <Skeleton className="h-20 w-full" />
                </div>
            ) : !feeds || feeds.length === 0 ? (
                <Card className="border-dashed border shadow-sm">
                    <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                        <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-4">
                            <Link2 className="h-6 w-6 text-muted-foreground" />
                        </div>
                        <h3 className="text-sm font-medium mb-1">No Post Feeds Yet</h3>
                        <p className="text-xs text-muted-foreground max-w-[280px] mb-4">
                            Post feeds allow you to target specific LinkedIn search URLs or structured keyword parameters.
                        </p>
                        <Button size="sm" onClick={startNew} className="text-xs">
                            <Plus className="h-3.5 w-3.5 mr-1.5" />
                            Create Your First Feed
                        </Button>
                    </CardContent>
                </Card>
            ) : (
                <Card className="border shadow-sm">
                    <CardContent className="p-0">
                        <Table>
                            <TableHeader className="bg-muted/50">
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="text-xs h-10 pl-4 font-semibold text-muted-foreground uppercase tracking-wider border-b">Name</TableHead>
                                    <TableHead className="text-xs h-10 font-semibold text-muted-foreground uppercase tracking-wider border-b">Parameters</TableHead>
                                    <TableHead className="text-xs h-10 text-right pr-4 font-semibold text-muted-foreground uppercase tracking-wider border-b">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {feeds.map((feed) => (
                                    <TableRow
                                        key={feed.id}
                                        className="group text-sm hover:bg-muted/40 transition-colors cursor-pointer"
                                        onClick={() => startEdit(feed)}
                                    >
                                        <TableCell className="py-3 pl-4">
                                            <div className="flex items-center gap-3 text-xs">
                                                <div className="h-8 w-8 rounded bg-muted flex items-center justify-center group-hover:bg-primary/5 transition-colors">
                                                    <Rss className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
                                                </div>
                                                <div className="flex flex-col">
                                                    <span className="font-semibold">{feed.name}</span>
                                                    <span className="text-[10px] text-muted-foreground">ID: {feed.id.split('-')[0]}</span>
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex items-center gap-2 max-w-[300px] lg:max-w-md">
                                                {feed.searchParams ? (
                                                    <div className="flex flex-wrap gap-1">
                                                        {(feed.searchParams as any).keywordsArray?.slice(0, 3).map((kw: string, i: number) => (
                                                            <Badge key={i} variant="outline" className="text-[9px] px-1.5 py-0 bg-primary/5 border-primary/20">
                                                                {kw}
                                                            </Badge>
                                                        ))}
                                                        {(feed.searchParams as any).keywordsArray?.length > 3 && (
                                                            <Badge variant="outline" className="text-[9px] px-1.5 py-0 bg-muted/50">
                                                                +{(feed.searchParams as any).keywordsArray.length - 3} more
                                                            </Badge>
                                                        )}
                                                        {(feed.searchParams as any).language && (
                                                            <Badge variant="secondary" className="text-[9px] px-1.5 py-0 uppercase">
                                                                {(feed.searchParams as any).language}
                                                            </Badge>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="text-[10px] text-muted-foreground truncate font-mono bg-muted/50 px-1.5 py-0.5 rounded">
                                                        {feed.url}
                                                    </span>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="pr-4 text-right">
                                            <div className="flex items-center justify-end gap-1 text-xs">
                                                <Button
                                                    size="icon"
                                                    variant="ghost"
                                                    className="h-7 w-7"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        startEdit(feed);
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
                                                        setFeedToDelete(feed);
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
            {/* Create/Edit Dialog */}
            <Dialog open={!!editingId} onOpenChange={(open) => !open && handleClose()}>
                <DialogContent className="max-w-xl p-0 flex flex-col border shadow-lg overflow-hidden">
                    <DialogHeader className="px-4 py-3 border-b bg-muted/30">
                        <div className="flex items-center gap-3 text-xs">
                            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
                                {editingId === "new" ? <Plus className="h-4 w-4 text-primary" /> : <Edit2 className="h-4 w-4 text-primary" />}
                            </div>
                            <div>
                                <DialogTitle className="text-sm font-semibold">
                                    {editingId === "new" ? "New Post Feed" : "Edit Post Feed"}
                                </DialogTitle>
                                <DialogDescription className="text-xs text-muted-foreground">
                                    Configure keywords, language and logic.
                                </DialogDescription>
                            </div>
                        </div>
                    </DialogHeader>

                    <FormProvider {...form}>
                        <form
                            id="feed-form"
                            noValidate
                            onSubmit={form.handleSubmit(onFormSubmit, (errors) => {
                                const firstMessage = Object.values(errors)[0]?.message;
                                setFormError(firstMessage ? String(firstMessage) : "Please fix the errors below.");
                            })}
                            className="flex flex-col max-h-[75vh]"
                        >
                            <div className="px-4 py-4 space-y-4 overflow-y-auto">
                                {formError && (
                                    <Alert variant="destructive">
                                        <AlertCircle className="h-4 w-4" />
                                        <AlertDescription className="text-xs">{formError}</AlertDescription>
                                    </Alert>
                                )}

                                <div className="border-b pb-4 text-xs">
                                    <FormField
                                        control={form.control}
                                        name="name"
                                        render={({ field }) => (
                                            <FormItem className="space-y-1.5">
                                                <FormLabel className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Feed Name</FormLabel>
                                                <FormControl>
                                                    <Input
                                                        {...field}
                                                        placeholder="e.g. CEO Marketing Posts"
                                                        className="h-9 text-sm"
                                                    />
                                                </FormControl>
                                                <FormMessage className="text-[10px]" />
                                            </FormItem>
                                        )}
                                    />

                                </div>

                                <Tabs defaultValue="legacy" className="w-full">
                                    <TabsList className="grid w-full grid-cols-2 h-8">
                                        <TabsTrigger value="legacy" className="text-xs flex items-center gap-1">
                                            <Link2 className="h-3 w-3" /> URL
                                        </TabsTrigger>
                                        <TabsTrigger value="structured" className="text-xs flex items-center gap-1">
                                            <Search className="h-3 w-3" /> Structured
                                        </TabsTrigger>
                                    </TabsList>
                                    <TabsContent value="structured" className="mt-6">
                                        <FeedParamsEditor />
                                    </TabsContent>
                                    <TabsContent value="legacy" className="mt-6 space-y-4">
                                        <FormField
                                            control={form.control}
                                            name="url"
                                            render={({ field }) => (
                                                <FormItem className="space-y-1.5">
                                                    <FormLabel className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">LinkedIn URL</FormLabel>
                                                    <FormControl>
                                                        <Input
                                                            {...field}
                                                            placeholder="https://www.linkedin.com/search/results/content/..."
                                                            className="h-9 text-sm font-mono"
                                                            value={field.value || ""}
                                                        />
                                                    </FormControl>
                                                    <FormDescription className="text-[10px] space-y-1">
                                                        <p className="font-medium">Paste a LinkedIn content search URL:</p>
                                                        <ol className="list-decimal list-inside space-y-0.5 text-muted-foreground">
                                                            <li>Follow <a href="https://www.linkedin.com/search/results/content/?datePosted=%22past-24h%22&sortBy=%22date%22" target="_blank" rel="noopener noreferrer" className="text-primary underline hover:no-underline">this link</a></li>
                                                            <li>Enter boolean search keywords expression according to <a href="https://www.linkedin.com/help/linkedin/answer/a524335" target="_blank" rel="noopener noreferrer" className="text-primary underline hover:no-underline">LinkedIn rules</a></li>
                                                            <li>Click enter and paste the link above.</li>
                                                            <li>Expression below should repeat what you entered in LinkedIn posts search string.</li>
                                                            <li>If you want to add authors industries or post types (author keywords don't work) - adjust it on the Structured tab.</li>
                                                            <li><strong>IMPORTANT.</strong> Consider several post feeds, if the boolean expression is too long. Unfortunately, LinkedIn limits its length.</li>
                                                        </ol>
                                                    </FormDescription>
                                                    <FormMessage className="text-[10px]" />
                                                </FormItem>
                                            )}
                                        />
                                        <BooleanQueryDisplay />
                                    </TabsContent>
                                </Tabs>
                            </div>

                            <DialogFooter className="px-4 py-3 border-t bg-muted/30 gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={handleClose}
                                    disabled={isSubmitting}
                                    className="h-9 px-4 text-xs"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    form="feed-form"
                                    className="h-9 px-4 text-xs"
                                    disabled={createMutation.isPending || updateMutation.isPending}
                                    data-testid="button-save-feed"
                                >
                                    {(createMutation.isPending || updateMutation.isPending) ? (
                                        <>
                                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                            Saving...
                                        </>
                                    ) : (
                                        <>
                                            <Save className="h-4 w-4 mr-2" />
                                            {editingId === "new" ? "Create Feed" : "Save Changes"}
                                        </>
                                    )}
                                </Button>
                            </DialogFooter>
                        </form>
                    </FormProvider>
                </DialogContent>
            </Dialog>
            {/* Delete Confirmation */}
            <AlertDialog open={!!feedToDelete} onOpenChange={(open) => !open && setFeedToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="h-5 w-5 text-amber-500" />
                            Delete Post Feed?
                        </AlertDialogTitle>
                        <AlertDialogDescription className="space-y-2 text-sm text-xs">
                            <p>Are you sure you want to delete <strong>"{feedToDelete?.name}"</strong>?</p>
                            <p className="text-amber-600 font-medium">
                                é‚ƒâˆ©â••Ã… Campaigns using this feed will reset their feed reference.
                            </p>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            onClick={() => feedToDelete && deleteMutation.mutate(feedToDelete.id)}
                            disabled={deleteMutation.isPending}
                        >
                            {deleteMutation.isPending ? "Deleting..." : "Delete Feed"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            {showPricingModal && (
                <PricingModal
                    isOpen={showPricingModal}
                    onOpenChange={setShowPricingModal}
                    featureName="Post Feeds"
                    description="Configure how you target content on LinkedIn. Upgrade to use these feeds in active automation campaigns."
                />
            )}
        </div>
    );
}

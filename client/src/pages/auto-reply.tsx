import { MessageSquare, Sparkles, Clock, Settings, Zap } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default function AutoReply() {
    return (
        <div className="p-4 lg:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded bg-primary/10 flex items-center justify-center">
                        <MessageSquare className="h-4 w-4 text-primary" />
                    </div>
                    <h2 className="text-sm font-semibold">Smart Reply</h2>
                </div>
            </div>
            <Card className="border shadow-sm overflow-hidden">
                <CardHeader className="p-8 text-center bg-muted/5">
                    <div className="mx-auto w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mb-4">
                        <Sparkles className="h-6 w-6 text-primary" />
                    </div>
                    <CardTitle className="text-xl font-bold">Smart Messaging is Coming Soon</CardTitle>
                    <CardDescription className="max-w-md mx-auto mt-2">Manage your first-touch responses and never miss a prospect again. Our AI-powered reply engine is currently in beta.</CardDescription>
                </CardHeader>
                <CardContent className="p-8 border-t border-dashed">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div className="space-y-2">
                            <div className="h-8 w-8 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-500">
                                <Clock className="h-4 w-4" />
                            </div>
                            <h4 className="text-sm font-semibold">Instant Response</h4>
                            <p className="text-xs text-muted-foreground">Reply to new messages within minutes to maximize conversion rates.</p>
                        </div>
                        <div className="space-y-2">
                            <div className="h-8 w-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-500">
                                <Settings className="h-4 w-4" />
                            </div>
                            <h4 className="text-sm font-semibold">Custom Triggers</h4>
                            <p className="text-xs text-muted-foreground">Define specific keywords or connection types that trigger customized replies.</p>
                        </div>
                        <div className="space-y-2">
                            <div className="h-8 w-8 rounded-lg bg-purple-500/10 flex items-center justify-center text-purple-500">
                                <Zap className="h-4 w-4" />
                            </div>
                            <h4 className="text-sm font-semibold">AI Personalization</h4>
                            <p className="text-xs text-muted-foreground">Leverage GPT-4 to craft personalized replies based on the prospect's profile.</p>
                        </div>
                    </div>
                    <div className="mt-8 flex justify-center">
                        <Button className="h-9 text-xs px-6 gap-2">
                            Join the Waitlist
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

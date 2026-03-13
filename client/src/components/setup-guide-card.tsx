import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, UserCircle, Building2, Zap, ArrowRight, Sparkles } from "lucide-react";
import { Link } from "wouter";

interface SetupGuideCardProps {
    completedSteps: number;
    hasAccount: boolean;
    hasPage: boolean;
    hasCampaign: boolean;
    onDismiss: () => void;
}

export function SetupGuideCard({ completedSteps, hasAccount, hasPage, hasCampaign, onDismiss }: SetupGuideCardProps) {
    const progressPercent = (completedSteps / 3) * 100;

    const steps = [
        {
            id: "account",
            title: "Connect LinkedIn Profile",
            description: "Link your LinkedIn account to Warmlike",
            icon: UserCircle,
            completed: hasAccount,
            action: { label: "Safe Connect", href: "/profile-ads" }
        },
        {
            id: "page",
            title: "Add Company Page (Optional)",
            description: "Warmlike on behalf of your dedicated page",
            icon: Building2,
            completed: hasPage,
            action: { label: "Add Page", href: "/pages" }
        },
        {
            id: "campaign",
            title: "Create First Campaign",
            description: "Warmlike posts to get organic traffic in return!",
            icon: Zap,
            completed: hasCampaign,
            action: { label: "Create Campaign", href: "/campaigns" }
        }
    ];

    const activeStep = !hasAccount ? "account" : (!hasPage && !hasCampaign) ? "page" : !hasCampaign ? "campaign" : "complete";

    return (
        <Card className="border-primary/20 bg-gradient-to-br from-primary/[0.03] to-primary/[0.01] shadow-md overflow-hidden relative">
            <div className="absolute top-0 right-0 p-4 opacity-5 pointer-events-none">
                <Sparkles className="h-24 w-24 text-primary" />
            </div>
            <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <CardTitle className="text-lg flex items-center gap-2">
                            Get Started with WarmLike
                        </CardTitle>
                        <CardDescription className="text-xs">Complete these steps to launch exponential growth of organic traffic to your LinkedIn</CardDescription>
                    </div>
                    <div className="text-right shrink-0">
                        <div className="flex items-center gap-2 text-xs mb-1 justify-end">
                            <span className="text-muted-foreground font-medium uppercase tracking-wider text-[10px]">Setup Progress</span>
                            <span className="font-bold text-primary">{completedSteps}/3</span>
                        </div>
                        <Progress value={progressPercent} className="h-1.5 w-24 bg-muted ml-auto" />
                    </div>
                </div>
            </CardHeader>
            <CardContent className="space-y-3 pb-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {steps.map((step) => {
                        const StepIcon = step.icon;
                        const isStepActive = step.id === activeStep;
                        return (
                            <div
                                key={step.id}
                                className={`flex flex-col p-3 rounded-lg border transition-all ${step.completed
                                    ? "bg-green-500/5 border-green-100 opacity-90"
                                    : isStepActive
                                        ? "bg-white border-primary shadow-sm"
                                        : "bg-muted/30 border-muted opacity-60"
                                    }`}
                            >
                                <div className="flex items-center justify-between mb-2">
                                    <div className={`p-1.5 rounded-md ${step.completed ? "bg-green-500 text-white" : isStepActive ? "bg-primary text-white" : "bg-muted text-muted-foreground"
                                        }`}>
                                        {step.completed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <StepIcon className="h-3.5 w-3.5" />}
                                    </div>
                                    {step.completed ? (
                                        <Badge variant="outline" className="text-[9px] px-1 h-4 border-green-200 text-green-700 bg-green-100 font-bold">DONE</Badge>
                                    ) : step.id === "page" ? (
                                        <Badge variant="outline" className="text-[9px] px-1 h-4 border-muted text-muted-foreground">OPTIONAL</Badge>
                                    ) : isStepActive && (
                                        <Badge variant="outline" className="text-[9px] px-1 h-4 border-primary/30 text-primary bg-primary/5">START HERE</Badge>
                                    )}
                                </div>

                                <h4 className="text-[13px] font-semibold mb-1 line-clamp-1">{step.title}</h4>
                                <p className="text-[11px] text-muted-foreground leading-tight mb-3 flex-1">
                                    {step.description}
                                </p>

                                {!step.completed && (
                                    <Link href={step.action.href}>
                                        <Button
                                            size="sm"
                                            variant={isStepActive ? "default" : "outline"}
                                            className="h-7 text-[11px] w-full font-semibold"
                                        >
                                            {step.action.label}
                                            <ArrowRight className="h-3 w-3 ml-1" />
                                        </Button>
                                    </Link>
                                )}
                            </div>
                        );
                    })}
                </div>

                <div className="flex justify-center pt-2">
                    <Button variant="ghost" size="sm" onClick={onDismiss} className="text-[11px] h-7 text-muted-foreground hover:text-foreground">
                        I'll do this later
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}

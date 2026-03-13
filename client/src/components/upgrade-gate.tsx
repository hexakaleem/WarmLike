import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Shield, ArrowRight } from "lucide-react";
import { Link } from "wouter";
import React from "react";

/**
 * SECURITY: Generic upgrade gate component
 * Shows upgrade prompts WITHOUT revealing internal subscription structure
 */

interface UpgradeGateProps {
    feature: string;
    description?: string;
    /** Optional custom message, otherwise shows generic upgrade prompt */
    message?: string;
    /** Show inline (small), banner (alert at top), or block (restrictive) */
    variant?: "inline" | "banner" | "block";
}

export function UpgradeGate({
    feature,
    description,
    message,
    variant = "block"
}: UpgradeGateProps) {
    const defaultMessage = message || "Upgrade your subscription to access this feature.";

    if (variant === "inline") {
        return (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Shield className="h-4 w-4" />
                <span>{defaultMessage}</span>
                <Link href="/subscription">
                    <Button size="sm" variant="ghost" className="h-auto p-0 hover:bg-transparent text-primary">
                        Upgrade <ArrowRight className="ml-1 h-3 w-3" />
                    </Button>
                </Link>
            </div>
        );
    }

    if (variant === "banner") {
        return (
            <Alert className="border-primary/20 bg-primary/5 py-2 px-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 w-full">
                    <div className="flex items-center gap-2 min-w-0">
                        <Shield className="h-3.5 w-3.5 text-primary shrink-0" />
                        <div className="min-w-0">
                            <p className="text-[11px] font-bold truncate">{feature}</p>
                            {description && (
                                <p className="text-[10px] text-muted-foreground truncate max-w-2xl">{description}</p>
                            )}
                        </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                        <p className="text-[10px] hidden lg:block text-muted-foreground">{defaultMessage}</p>
                        <Link href="/subscription">
                            <Button size="sm" className="h-6 text-[10px] px-2">
                                Upgrade <ArrowRight className="ml-1 h-3 w-3" />
                            </Button>
                        </Link>
                    </div>
                </div>
            </Alert>
        );
    }

    return (
        <Alert className="border-primary/50 bg-primary/5 py-8 px-6">
            <div className="flex flex-col items-center text-center gap-4 py-4 w-full">
                <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                    <Shield className="h-6 w-6 text-primary" />
                </div>
                <div>
                    <h3 className="text-lg font-bold">{feature}</h3>
                    {description && (
                        <p className="text-sm text-muted-foreground mt-1 max-w-md">{description}</p>
                    )}
                </div>
                <div className="flex flex-col items-center gap-3">
                    <p className="text-sm font-medium">{defaultMessage}</p>
                    <Link href="/subscription">
                        <Button size="lg" className="px-8 font-semibold">
                            Upgrade Subscription <ArrowRight className="ml-2 h-4 w-4" />
                        </Button>
                    </Link>
                </div>
            </div>
        </Alert>
    );
}

/**
 * Conditional wrapper that shows content or upgrade gate
 */
interface FeatureGateProps {
    hasAccess: boolean;
    feature: string;
    description?: string;
    children: React.ReactNode;
    variant?: "inline" | "banner" | "block";
}

export function FeatureGate({
    hasAccess,
    feature,
    description,
    children,
    variant = "block"
}: FeatureGateProps) {
    if (hasAccess) {
        return <>{children}</>;
    }

    return (
        <UpgradeGate
            feature={feature}
            description={description}
            variant={variant}
        />
    );
}

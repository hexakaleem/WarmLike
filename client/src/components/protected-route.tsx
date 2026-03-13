import { useSubscription } from "@/hooks/use-subscription";
import { Loader2, Shield } from "lucide-react";
import { Redirect } from "wouter";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";

/**
 * SECURITY: Route-level access control
 * Protects entire pages based on subscription status
 */

interface ProtectedRouteProps {
    children: React.ReactNode;
    /** Require active subscription */
    requireActive?: boolean;
    /** Require admin access */
    requireAdmin?: boolean;
    /** Redirect path if access denied (default: /subscription) */
    redirectTo?: string;
    /** Check specific capability */
    requireCapability?: keyof ReturnType<typeof useSubscription>;
}

export function ProtectedRoute({
    children,
    requireActive = true,
    requireAdmin = false,
    redirectTo = "/subscription",
    requireCapability,
}: ProtectedRouteProps) {
    const subscription = useSubscription();

    // Show loading state while checking access
    if (subscription.isLoading) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    // Admin check
    if (requireAdmin && !subscription.isAdmin) {
        return (
            <div className="flex items-center justify-center min-h-screen p-4">
                <Alert className="max-w-md border-destructive">
                    <Shield className="h-4 w-4" />
                    <AlertTitle>Access Denied</AlertTitle>
                    <AlertDescription>
                        This page requires administrator access.
                        <div className="mt-4">
                            <Link href="/">
                                <Button variant="outline" size="sm">
                                    Go to Dashboard
                                </Button>
                            </Link>
                        </div>
                    </AlertDescription>
                </Alert>
            </div>
        );
    }

    // Active subscription check
    if (requireActive && !subscription.isActive && !subscription.isAdmin) {
        return <Redirect to={redirectTo} />;
    }

    // Specific capability check
    if (requireCapability) {
        const hasCapability = subscription[requireCapability];
        if (!hasCapability && !subscription.isAdmin) {
            return <Redirect to={redirectTo} />;
        }
    }

    // Access granted
    return <>{children}</>;
}

/**
 * Higher-order component to protect routes
 */
export function withProtectedRoute<P extends object>(
    Component: React.ComponentType<P>,
    options: Omit<ProtectedRouteProps, "children"> = {}
) {
    return function ProtectedComponent(props: P) {
        return (
            <ProtectedRoute {...options}>
                <Component {...props} />
            </ProtectedRoute>
        );
    };
}

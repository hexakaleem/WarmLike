import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useLocation } from "wouter";

interface PricingModalProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    featureName?: string;
    description?: string;
}

export function PricingModal({ isOpen, onOpenChange, featureName, description }: PricingModalProps) {
    const [, setLocation] = useLocation();

    const handleGoToSubscription = () => {
        onOpenChange(false);
        setLocation("/subscription");
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="text-center space-y-4">
                    <DialogTitle className="text-xl font-semibold">
                        {featureName ? `Subscription Required for ${featureName}` : "Subscription Required"}
                    </DialogTitle>
                    <DialogDescription className="text-base">
                        {description || "You're not currently subscribed. Subscribe to a plan to unlock this feature and start growing your LinkedIn presence."}
                    </DialogDescription>
                </DialogHeader>

                <DialogFooter className="flex flex-col sm:flex-row gap-2 mt-6">
                    <Button
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        className="w-full sm:w-auto"
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={handleGoToSubscription}
                        className="w-full sm:w-auto"
                    >
                        View Subscription Plans
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

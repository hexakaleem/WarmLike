import type { Request, Response, NextFunction } from "express";
import type { IStorage } from "../repositories/storage";

/**
 * SECURITY: Resource ownership validation middleware
 * Replaces 45+ manual ownership checks
 * Ensures users can only access/modify their own resources
 */

type ResourceType =
    | 'campaign'
    | 'linkedinAccount'
    | 'linkedinPage'
    | 'filter'
    | 'accountRequest'
    | 'rentedAccountRequest';

/**
 * Capitalize first letter of string
 */
function capitalize(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Create ownership middleware for a specific resource type
 */
export function requireOwnership(
    storage: IStorage,
    resourceType: ResourceType,
    options: {
        paramName?: string;
        allowAdmin?: boolean;
        attachToRequest?: boolean;
    } = {}
) {
    const {
        paramName = 'id',
        allowAdmin = true,
        attachToRequest = true
    } = options;

    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const resourceId = req.params[paramName];
            const userId = req.session!.userId; // Auth middleware ensures this exists

            if (!resourceId) {
                return res.status(400).json({
                    message: "Resource ID required"
                });
            }

            // Admin bypass (if enabled)
            if (allowAdmin && req.session?.isAdmin) {
                return next();
            }

            // Fetch resource from storage
            const methodName = `get${capitalize(resourceType)}` as keyof IStorage;
            const method = storage[methodName] as any;

            if (typeof method !== 'function') {
                console.error(`Storage method ${String(methodName)} not found`);
                return res.status(500).json({
                    message: "Internal server error"
                });
            }

            const resource = await method.call(storage, resourceId);

            // Resource not found
            if (!resource) {
                return res.status(404).json({
                    message: "Resource not found"
                });
            }

            // Check ownership
            if (resource.userId !== userId) {
                // Use 404 instead of 403 to not reveal resource existence
                return res.status(404).json({
                    message: "Resource not found"
                });
            }

            // Optionally attach resource to request for downstream use
            if (attachToRequest) {
                (req as any)[resourceType] = resource;
            }

            next();
        } catch (error: any) {
            console.error(`[Ownership Check Error]`, error);
            res.status(500).json({
                message: "Failed to verify resource ownership"
            });
        }
    };
}

/**
 * Generic resource access validator
 * Checks if user can access a resource (ownership OR admin)
 */
export async function canAccessResource(
    storage: IStorage,
    userId: string,
    isAdmin: boolean,
    resourceType: ResourceType,
    resourceId: string
): Promise<boolean> {
    // Admin can access all
    if (isAdmin) return true;

    // Fetch and check ownership
    const methodName = `get${capitalize(resourceType)}` as keyof IStorage;
    const method = storage[methodName] as any;

    if (typeof method !== 'function') {
        return false;
    }

    const resource = await method.call(storage, resourceId);
    return resource && resource.userId === userId;
}

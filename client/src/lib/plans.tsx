import React from "react";
import { Shield } from "lucide-react";

export const plans = [
    {
        id: "personal",
        name: "Personal Plan",
        price: "$49",
        priceValue: 49,
        period: "month",
        safetyLabel: "100% Safe",
        hasTrial: true,
        description: (
            <>
                Your LinkedIn account - <b>risk free</b>.<br></br><br></br>Warmlike on behalf of your own personal LinkedIn profile to increase engagement and reach.
            </>
        ),
        features: [
            "1 personal LinkedIn account",
            "1000 daily reactions",
            "4 active campaigns",
            "All reaction types",
            "Custom frequency settings",
            "Location, keywords, etc. filtering",
            "Real-time analytics",
            "AI campaign builder",
            "Advanced filters",
            "Custom frequency settings",
        ],
    },
    {
        id: "company",
        name: "Company Plan",
        price: "$99",
        priceValue: 99,
        period: "month",
        safetyLabel: "200% Safe!",
        description: (
            <>
                <b>Company page campaigns!</b><br></br><br></br>Warmlike on behalf of your company page using our managed virtual accounts. Perfect for business growth and brand awareness.
            </>
        ),
        features: [
            "1 company page",
            "1 managed virtual account",
            "1000 daily reactions",
            "4 active campaigns",
            "All reaction types",
            "Custom frequency settings",
            "Location, keywords, etc. filtering",
            "Real-time analytics",
            "AI campaign builder",
            "Advanced filters",
            "Requires moderation",
        ],
    },
    {
        id: "custom",
        name: "Custom Plan",
        price: "Custom Pricing",
        priceValue: 0,
        period: "Custom",
        safetyLabel: "Unlimited Everything!",
        description: "Need more reactions, campaigns, accounts, or advanced solutions? Contact us for a tailored plan designed to fit your specific business goals and industry needs. Custom limits, white-label options, and dedicated support.",
        features: [
            "White Label feature",
            "Unlimited accounts",
            "Unlimited campaigns",
            "Unlimited daily reactions",
            "Custom scalable workflows",
            "Custom AI implementations",
            "Dedicated account manager",
            "Priority support & SLA",
            "Custom integration options",
            "Advanced analytics & reporting",
            "Volume discounts available",
        ],
        isCustom: true,
    },
];

export const planHierarchy: Record<string, number> = {
    free: 0,
    personal: 1,
    company: 2,
    custom: 3,
};

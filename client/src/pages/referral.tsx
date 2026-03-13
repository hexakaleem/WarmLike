import { useEffect } from "react";
import { useRoute, useLocation } from "wouter";

export default function Referral() {
  const [, params] = useRoute("/ref/:code");
  const [, setLocation] = useLocation();
  const code = params?.code || "";

  useEffect(() => {
    async function handleReferral() {
      if (code) {
        try {
          const response = await fetch(`/api/affiliate/validate/${code}`);
          const data = await response.json();
          
          if (data.valid) {
            localStorage.setItem("referralCode", code.toLowerCase());
          }
        } catch (error) {
          // Silently ignore validation errors
        }
      }
      
      // Always redirect to main page
      setLocation("/");
    }

    handleReferral();
  }, [code, setLocation]);

  // Show nothing while redirecting
  return null;
}

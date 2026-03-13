import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import warmlike_logo from "@assets/warmlike-logo.png";

export default function Privacy() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b sticky top-0 bg-background z-50">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center">
            <img src={warmlike_logo} alt="" className="h-8 w-8 rounded-full" />
            <span className="text-xl font-bold -ml-1 text-[#0a6cc2]">armLike</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button variant="ghost" size="sm" asChild>
              <Link href="/">
                <ArrowLeft className="h-4 w-4 mr-1" />
                Back
              </Link>
            </Button>
          </div>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-6 py-12">
        <h1 className="text-3xl font-bold mb-8">Privacy Policy</h1>
        <p className="text-sm text-muted-foreground mb-8">Last updated: January 2026</p>

        <div className="prose prose-slate dark:prose-invert max-w-none space-y-6">
          <section className="space-y-4">
            <h2 className="text-xl font-semibold">1. Introduction</h2>
            <p className="text-muted-foreground">
              WarmLike ("we," "our," or "us") provides a technology interface platform that enables users to manage their professional networking activities. This Privacy Policy explains how we collect, use, and protect information when you use our platform.
            </p>
            <p className="text-muted-foreground">
              WarmLike is committed to ensuring the protection, confidentiality, and security of our users' personal data in accordance with applicable data protection laws, including the General Data Protection Regulation (GDPR) where applicable.
            </p>
            <p className="text-muted-foreground">
              By using our services, you acknowledge and agree to this Privacy Policy.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">2. Nature of Our Service</h2>
            <p className="text-muted-foreground">
              WarmLike operates as a <strong>technology interface provider</strong>. Our platform provides tools and interfaces that users may choose to utilize for their professional networking activities. We do not control, direct, or supervise how users choose to use these tools.
            </p>
            <p className="text-muted-foreground">
              Users are solely responsible for their own actions, configurations, and use of our platform. WarmLike does not act as an agent for users and does not execute actions on behalf of users. The platform merely provides an interface through which users can configure and manage their own settings.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">3. Information We Collect</h2>
            <p className="text-muted-foreground">We collect information you provide directly to us, including:</p>
            
            <h3 className="text-lg font-medium mt-4">a. Registration Data</h3>
            <p className="text-muted-foreground">
              Users must provide a valid email address and account information during registration. This data is used to create and manage your account. We retain this information for 30 days after account deletion.
            </p>
            
            <h3 className="text-lg font-medium mt-4">b. Billing Data</h3>
            <p className="text-muted-foreground">
              For paid subscriptions, users provide billing information such as payment details. Payment processing is handled through our third-party payment processor (Stripe). We do not store complete payment card information.
            </p>
            
            <h3 className="text-lg font-medium mt-4">c. Platform Configuration Data</h3>
            <p className="text-muted-foreground">
              We store campaign configurations, filter settings, and preferences that you set within the platform. This data is used solely to provide the service functionality you have configured.
            </p>
            
            <h3 className="text-lg font-medium mt-4">d. Connected Account Data</h3>
            <p className="text-muted-foreground">
              When you connect external accounts through our secure integration partners, we store connection identifiers and metadata necessary for the interface to function. We do not store your credentials for connected platforms directly.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">4. How We Use Your Information</h2>
            <p className="text-muted-foreground">We process data in compliance with your instructions and our service terms. Data is used as follows:</p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li>To create and manage your user account</li>
              <li>To process subscription payments and billing</li>
              <li>To provide the platform interface and functionality you configure</li>
              <li>To send administrative notifications (invoices, service updates, security alerts)</li>
              <li>To provide customer support when requested</li>
              <li>To analyze platform usage and improve our services (aggregated, anonymized data only)</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">5. Data Sharing</h2>
            <p className="text-muted-foreground">
              WarmLike does not sell or share personal data with third parties for marketing purposes. We only share information as follows:
            </p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li><strong>Service Providers:</strong> We use trusted third-party providers for payment processing (Stripe), email communications (Resend), and infrastructure hosting. These providers process data only as necessary to deliver their services.</li>
              <li><strong>Integration Partners:</strong> Connection data is shared with our secure integration partners solely to enable the platform functionality.</li>
              <li><strong>Legal Requirements:</strong> We may disclose data in response to valid legal requests by public authorities, including law enforcement.</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">6. Data Security</h2>
            <p className="text-muted-foreground">
              We implement appropriate technical and organizational measures to protect personal information against unauthorized access, alteration, disclosure, or destruction. All data is encrypted in transit and at rest. We regularly review and update our security practices.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">7. Data Retention</h2>
            <p className="text-muted-foreground">
              We retain your information for as long as your account is active or as needed to provide services. Upon account deletion:
            </p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li>Registration data is retained for 30 days before permanent deletion</li>
              <li>Campaign configurations and logs are deleted within 30 days</li>
              <li>Billing records may be retained as required by financial regulations</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">8. Your Rights</h2>
            <p className="text-muted-foreground">You have the following rights regarding your personal data:</p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li><strong>Access:</strong> Request a copy of your personal data</li>
              <li><strong>Correction:</strong> Request correction of inaccurate data</li>
              <li><strong>Deletion:</strong> Request deletion of your personal data</li>
              <li><strong>Portability:</strong> Request an export of your data in a portable format</li>
              <li><strong>Withdrawal of Consent:</strong> Withdraw consent to data processing at any time (note: some features may no longer function)</li>
              <li><strong>Objection:</strong> Object to certain types of processing</li>
            </ul>
            <p className="text-muted-foreground mt-4">
              To exercise these rights, contact us at contact@warmlike.com from your registered email address. We will respond within 30 days as required by applicable law.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">9. Third-Party Platforms</h2>
            <p className="text-muted-foreground">
              Our platform provides interfaces to connect with third-party professional networking platforms. Your use of those platforms is governed by their respective terms of service and privacy policies, not by WarmLike. We are not responsible for the privacy practices of third-party platforms.
            </p>
            <p className="text-muted-foreground">
              Users are solely responsible for ensuring their use of our platform and connected services complies with all applicable third-party terms of service.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">10. Cookies</h2>
            <p className="text-muted-foreground">
              We use essential cookies to maintain your session and authentication state. These cookies are necessary for the platform to function and do not require consent. We do not use tracking or advertising cookies.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">11. Trademarks</h2>
            <p className="text-muted-foreground">
              LinkedIn and related marks are registered trademarks of LinkedIn Corporation or its affiliates. The use of those trademarks in connection with WarmLike does not signify any affiliation with or endorsement by LinkedIn. WarmLike is an independent technology interface provider.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">12. Changes to This Policy</h2>
            <p className="text-muted-foreground">
              We may update this Privacy Policy from time to time. Changes will take effect immediately upon publication on this page. We will update the "Last updated" date accordingly. Your continued use of our services following publication of changes constitutes acceptance of the updated policy.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">13. Contact Information</h2>
            <p className="text-muted-foreground">
              If you have any questions, concerns, or complaints regarding this Privacy Policy or our data practices, please contact us at:{" "}
              <a href="mailto:contact@warmlike.com" className="text-[#0d87f2] hover:underline">
                contact@warmlike.com
              </a>
            </p>
          </section>
        </div>
      </main>
      <footer className="border-t py-8 mt-12">
        <div className="max-w-4xl mx-auto px-6 text-center text-sm text-muted-foreground">
          <p>&copy; {new Date().getFullYear()} WarmLike. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}

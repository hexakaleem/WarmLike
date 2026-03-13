import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import warmlike_logo from "@assets/warmlike-logo.png";

export default function Terms() {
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
        <h1 className="text-3xl font-bold mb-8">Terms of Service</h1>
        <p className="text-sm text-muted-foreground mb-8">Last updated: January 2026</p>

        <div className="prose prose-slate dark:prose-invert max-w-none space-y-6">
          <section className="space-y-4">
            <h2 className="text-xl font-semibold">Preamble</h2>
            <p className="text-muted-foreground">
              This User License Agreement ("Agreement") constitutes a legal agreement between you ("User") and WarmLike ("Company") for the use of WarmLike's platform and services. By accessing or using WarmLike's services, you agree to be bound by the terms and conditions of this Agreement.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">1. Acceptance of Terms</h2>
            <p className="text-muted-foreground">
              By using WarmLike's services, you unreservedly accept these general terms and conditions, privacy policies, and any additional rules or policies we publish. The terms and conditions include:
            </p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li><strong>General Conditions:</strong> You must read and accept all terms of this Agreement and relevant policies, such as the Privacy Policy, before using our services. If you do not accept these terms, you must not use our services.</li>
              <li><strong>Changes:</strong> WarmLike reserves the right to modify these terms at any time. Changes take effect immediately upon publication on our website. It is your responsibility to regularly check for updates. Your continued use of the services following publication of changes constitutes acceptance of the new terms.</li>
              <li><strong>Eligibility:</strong> You must be at least 18 years old to use our services. By using our services, you represent and warrant that you have the right, authority, and capacity to enter into this Agreement.</li>
              <li><strong>Compliance with Laws:</strong> You agree to use WarmLike's services only for lawful purposes and in compliance with all applicable local, national, and international laws.</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">2. Description of Services</h2>
            <p className="text-muted-foreground">
              WarmLike provides a <strong>technology interface platform</strong> that enables users to configure and manage their professional networking activities. Our platform offers:
            </p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li><strong>Campaign Configuration Tools:</strong> Interface to set up and manage engagement preferences</li>
              <li><strong>Account Connection Interface:</strong> Secure integration with professional networking platforms through our technology partners</li>
              <li><strong>Analytics Dashboard:</strong> Visibility into platform activity and engagement metrics</li>
              <li><strong>Support and Documentation:</strong> Resources to help users configure their platform settings</li>
            </ul>
            <p className="text-muted-foreground mt-4">
              <strong>Important:</strong> WarmLike operates solely as a technology interface provider. We provide tools that users may configure according to their own preferences and requirements. The platform does not execute actions on behalf of users; rather, it provides an interface through which users control their own settings and configurations.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">3. User Responsibility and Third-Party Platforms</h2>
            <p className="text-muted-foreground">
              <strong>You are solely responsible</strong> for:
            </p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li>Your configurations, settings, and use of the WarmLike platform</li>
              <li>Ensuring your use of our platform complies with all applicable terms of service of connected third-party platforms, including but not limited to LinkedIn</li>
              <li>Any actions, activities, or outcomes resulting from your use of our platform</li>
              <li>Understanding and accepting the terms of service of any third-party platform you choose to connect</li>
            </ul>
            <p className="text-muted-foreground mt-4">
              <strong>WarmLike does not:</strong>
            </p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li>Act as your agent or representative on any third-party platform</li>
              <li>Control, direct, or supervise how you choose to use our technology interface</li>
              <li>Guarantee compatibility with or acceptance by any third-party platform</li>
              <li>Accept responsibility for your compliance with third-party terms of service</li>
            </ul>
            <p className="text-muted-foreground mt-4">
              Users acknowledge that third-party platforms may have terms of service that restrict certain types of activity. It is your sole responsibility to review, understand, and comply with such terms. WarmLike provides technology tools; how you choose to use those tools is entirely your decision and responsibility.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">4. User Accounts</h2>
            <p className="text-muted-foreground">
              To access WarmLike's services, you must create a user account. You agree to:
            </p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li><strong>Accurate Information:</strong> Provide accurate, complete, and up-to-date information during registration</li>
              <li><strong>Account Security:</strong> Maintain the confidentiality of your login credentials. Notify us immediately of any unauthorized access</li>
              <li><strong>Account Activities:</strong> Accept responsibility for all activities conducted through your account</li>
              <li><strong>Single Account:</strong> Maintain only one account per person unless explicitly authorized</li>
            </ul>
            <p className="text-muted-foreground mt-4">
              WarmLike reserves the right to refuse registration or close accounts if information is found to be inaccurate or incomplete.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">5. Restrictions on Use</h2>
            <p className="text-muted-foreground">You agree not to:</p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li>Use the services for any illegal, fraudulent, or abusive purposes</li>
              <li>Attempt to damage, disable, overload, or impair our servers or systems</li>
              <li>Attempt to gain unauthorized access to our services or other users' accounts</li>
              <li>Transmit harmful, threatening, abusive, or objectionable content</li>
              <li>Infringe on intellectual property rights of WarmLike or third parties</li>
              <li>Resell, distribute, or transfer access to our services without authorization</li>
              <li>Reverse-engineer, decompile, or attempt to extract source code from our platform</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">6. Subscription and Payment</h2>
            <p className="text-muted-foreground">
              WarmLike services are offered on a subscription basis. By subscribing, you agree to:
            </p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li>Pay the applicable subscription fees as published on our website</li>
              <li>Automatic renewal unless cancelled before the renewal date</li>
              <li>Provide valid and current payment information</li>
              <li>Accept that fees are non-refundable except as required by applicable law</li>
            </ul>
            <p className="text-muted-foreground mt-4">
              WarmLike reserves the right to update pricing at any time. Users will be notified of pricing changes at least 30 days in advance. If you do not accept new pricing, you may cancel your subscription before the new pricing takes effect.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">7. Intellectual Property</h2>
            <p className="text-muted-foreground">
              WarmLike and its licensors retain all intellectual property rights related to our services, including APIs, software, documentation, designs, trademarks, and logos. No ownership rights are transferred to users under this Agreement.
            </p>
            <p className="text-muted-foreground mt-4">
              <strong>License Grant:</strong> WarmLike grants you a limited, non-exclusive, non-transferable, and revocable license to access and use our platform in accordance with this Agreement and your subscription plan.
            </p>
            <p className="text-muted-foreground mt-4">
              <strong>User Content:</strong> You retain ownership of content you submit through our platform. By submitting content, you grant WarmLike a license to use this content as necessary to provide our services.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">8. Trademarks</h2>
            <p className="text-muted-foreground">
              LinkedIn and related marks are registered trademarks of LinkedIn Corporation or its affiliates. The use of those trademarks in connection with WarmLike does not signify any affiliation with or endorsement by LinkedIn. WarmLike is an independent technology interface provider.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">9. Service Availability</h2>
            <p className="text-muted-foreground">
              WarmLike strives to maintain high service availability but does not guarantee uninterrupted service. We may modify, suspend, or discontinue any part of our services at any time. Third-party platform changes may affect our service functionality without our control.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">10. Limitation of Liability</h2>
            <p className="text-muted-foreground">
              To the maximum extent permitted by law:
            </p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li>WarmLike shall not be liable for any indirect, incidental, special, consequential, or punitive damages, including loss of profits, data, business opportunities, or reputation</li>
              <li>WarmLike shall not be liable for any consequences arising from your use of our platform in connection with third-party services</li>
              <li>WarmLike shall not be liable for any actions taken by third-party platforms in response to your activities</li>
              <li>Our total liability shall not exceed the amount you paid to WarmLike in the 12 months preceding the claim</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">11. Disclaimer of Warranties</h2>
            <p className="text-muted-foreground">
              Our services are provided "AS IS" and "AS AVAILABLE" without warranties of any kind, whether express or implied, including but not limited to:
            </p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li>Warranties of merchantability, fitness for a particular purpose, or non-infringement</li>
              <li>Warranties that our services will meet your specific requirements</li>
              <li>Warranties that our services will be uninterrupted, timely, secure, or error-free</li>
              <li>Warranties regarding compatibility with or acceptance by any third-party platform</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">12. Indemnification</h2>
            <p className="text-muted-foreground">
              You agree to indemnify and hold harmless WarmLike and its officers, directors, employees, and agents from any claims, damages, losses, or expenses (including reasonable legal fees) arising from:
            </p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li>Your use of our services</li>
              <li>Your violation of this Agreement</li>
              <li>Your violation of any third-party rights or terms of service</li>
              <li>Any content you submit through our platform</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">13. Termination</h2>
            <p className="text-muted-foreground">
              WarmLike may terminate or suspend your account at any time for violation of these terms. You may cancel your subscription at any time through your account settings. Upon termination:
            </p>
            <ul className="list-disc pl-6 text-muted-foreground space-y-2">
              <li>Your right to use our services ceases immediately</li>
              <li>Your data will be retained and deleted according to our Privacy Policy</li>
              <li>No refunds will be provided for unused subscription periods except as required by law</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">14. Governing Law and Disputes</h2>
            <p className="text-muted-foreground">
              This Agreement shall be governed by and construed in accordance with applicable laws. Any disputes arising from or relating to this Agreement shall be resolved through binding arbitration or in courts of competent jurisdiction.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">15. Severability</h2>
            <p className="text-muted-foreground">
              If any provision of this Agreement is found to be unenforceable or invalid, that provision shall be limited or eliminated to the minimum extent necessary, and the remaining provisions shall continue in full force and effect.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">16. Contact Information</h2>
            <p className="text-muted-foreground">
              If you have any questions about these Terms of Service, please contact us at:{" "}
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

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Check, Users, MessageSquare, BarChart3, Target, Clock, Settings, MapPin, Zap, Shield, TrendingUp, Mail, Bold, Building2, Sparkles, Eye, LineChart, Menu, X } from "lucide-react";
import { Link } from "wouter";
import { useState, useEffect } from "react";
import { ThemeToggle } from "@/components/theme-toggle";

import logoImage from "@assets/logo-optimized.png";
import heroImage from "@assets/ChatGPT Image Nov 24, 2025, 06_56_28 PM_1764008256020.png";
import growthChartImage from "@assets/ChatGPT Image Nov 24, 2025, 06_55_29 PM_1764008256020.png";
import analyticsImage from "@assets/ChatGPT Image Nov 24, 2025, 06_54_07 PM_1764008256020.png";
import featureIconsImage from "@assets/ChatGPT Image Nov 24, 2025, 06_46_02 PM_1764008256021.png";
import dashboardIconImage from "@assets/ChatGPT Image Nov 24, 2025, 06_45_27 PM_1764008256021.png";
import workflowImage from "@assets/ChatGPT Image Nov 24, 2025, 06_45_10 PM_1764008256021.png";

import topRatedLogo from "@assets/top-rated logo_1764148970515.png";
import advisorsBusinessHourLogo from "@assets/Screenshot 2025-11-26 at 10.20.06_1764148989698.png";
import advisorsBusinessHourLogoDark from "@assets/night-night_1764356761765.png";
import beingMarketingLogo from "@assets/being_marketing_logo_1764149011401.jpeg";
import beingMarketingLogoDark from "@assets/3 night_1764356381281.png";
import braveHeartsTvLogo from "@assets/BraveHeartsTV-Network-Icon-Round-Logo-5000-x-5000px-Small_1764149017830.png";
import kinovartaLogo from "@assets/kinovarta_logo_1764149022076.jpeg";
import kinovartaLogoDark from "@assets/output-onlinepngtools (5)_1764356550002.png";

import ChatGPT_Image_Nov_24__2025__06_01_25_PM from "@assets/ChatGPT Image Nov 24, 2025, 06_01_25 PM.png";

import warmlike_logo from "@assets/warmlike-logo.png";
import heroImageDark from "@assets/hero image_1764354469670.png";
import analyticsImageDark from "@assets/output-onlinepngtools (7)_1764356258245.png";

import { useTheme } from "@/components/theme-provider";
import {
  AnimatedHeroSection,
  AnimatedStep1Section,
  AnimatedStep2Section,
  AnimatedStep3Section,
  AnimatedStep4Section,
  AnimatedStep5Section,
  AnimatedFinalCTA,
  ScrollIndicator
} from "./landing-animated";

import output_onlinepngtools__8_ from "@assets/output-onlinepngtools (8).png";

import ChatGPT_Image_Nov_24__2025__06_05_46_PM from "@assets/ChatGPT Image Nov 24, 2025, 06_05_46 PM.png";

import what_is_warmlike from "@assets/what is warmlike.png";

import hero_image from "@assets/hero image.png";

import _4_night from "@assets/4 night.png";

// EASY REVERT: Change this to false to remove all visuals from the landing page
const SHOW_VISUALS = true;

function StickyMenu() {
  const [isVisible, setIsVisible] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      // Show after scrolling past 100px (for the animated section at top)
      setIsVisible(window.scrollY > 100);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  if (!isVisible) return null;

  const navLinks = [
    { href: "#top", label: "How it works", testId: "sticky-menu-how-it-works" },
    { href: "#use-cases", label: "Use cases", testId: "sticky-menu-use-case" },
    { href: "#features", label: "Features", testId: "sticky-menu-features" },
    { href: "#case-study", label: "Case study", testId: "sticky-menu-case-study" },
    { href: "#pricing", label: "Pricing", testId: "sticky-menu-pricing" },
    { href: "#affiliate", label: "Affiliates", testId: "sticky-menu-affiliate" },
  ];

  return (
    <nav
      className="fixed top-0 left-0 right-0 z-50 bg-background/95 backdrop-blur-sm border-b transition-transform duration-300"
      data-testid="sticky-menu"
    >
      <div className="max-w-7xl mx-auto px-6 md:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center gap-8">
            <a href="#" className="flex items-center" data-testid="sticky-menu-logo">
              <img src={warmlike_logo} alt="" className="h-7 w-7 rounded-full mt-[0px] mb-[0px]" />
              <span className="text-xl font-bold -ml-1 text-[#0a6cc2]">armLike</span>
            </a>
            <div className="hidden md:flex gap-6">
              {navLinks.map((link) => (
                <a key={link.href} href={link.href} className="text-sm hover-elevate px-3 py-2 rounded-md" data-testid={link.testId}>{link.label}</a>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button asChild className="hidden sm:inline-flex text-white" data-testid="sticky-menu-get-started">
              <Link href="/login">Get Started</Link>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              data-testid="sticky-menu-burger"
            >
              {isMobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          </div>
        </div>
      </div>
      {isMobileMenuOpen && (
        <div className="md:hidden border-t bg-background/95 backdrop-blur-sm" data-testid="sticky-menu-mobile">
          <div className="px-6 py-4 space-y-2">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="block text-sm hover-elevate px-3 py-2 rounded-md"
                data-testid={`${link.testId}-mobile`}
                onClick={() => setIsMobileMenuOpen(false)}
              >
                {link.label}
              </a>
            ))}
            <div className="pt-2 sm:hidden">
              <Button asChild className="w-full" data-testid="sticky-menu-get-started-mobile">
                <Link href="/login">Get Started</Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}
function HeroSection() {
  const { theme } = useTheme();
  const isDarkMode = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

  return (
    <section id="section-hero" className="min-h-screen flex items-start pt-16 md:pt-20 pb-16 bg-background" data-testid="section-hero">
      <div className="max-w-7xl mx-auto px-6 md:px-8 w-full">
        <div className={`grid ${SHOW_VISUALS ? 'lg:grid-cols-[3fr,2fr]' : 'grid-cols-1'} gap-12 items-center`}>
          <div className="text-center space-y-6">
            <div className="inline-block lg:text-left text-center">
              <h1 className="sm:text-4xl lg:text-[40px] font-bold lg:whitespace-nowrap text-[40px] text-foreground" data-testid="text-hero-title">Win-Win at LinkedIn Easily</h1>
              <div className="space-y-3 mt-6">
                <p className="text-[47px] lg:text-[26px] lg:whitespace-nowrap font-bold lg:text-justify lg:[text-align-last:justify] text-[#0d87f2]" data-testid="text-hero-subtitle">Well-Deserved 100% Organic Traffic 24/7</p>
                <p className="text-[19px] lg:text-[21px] lg:whitespace-nowrap text-muted-foreground font-semibold lg:text-justify lg:[text-align-last:justify]" data-testid="text-hero-subtext">Warmlike Targeted Posts to Appreciate Prospects</p>
                <p className="text-[18px] lg:text-[18px] lg:whitespace-nowrap text-foreground font-bold lg:text-justify lg:[text-align-last:justify]" data-testid="text-hero-main">While You Get Exponential Reach, Inbound Leads & Sales</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-4 justify-center mt-8 text-[12px]">
              <Badge variant="outline" className="font-normal text-[14px] border-red-400/40 text-red-700/80 dark:text-red-400/80 bg-red-500/10 dark:bg-red-500/15" data-testid="badge-no-spam"> <s>Outbound Outreach or SPAM</s></Badge>
              <Badge variant="outline" className="font-normal text-[14px] border-yellow-400/40 text-yellow-700/80 dark:text-yellow-400/80 bg-yellow-500/10 dark:bg-yellow-500/15" data-testid="badge-no-posting"> <s>Pods or Violations</s></Badge>
              <Badge variant="outline" className="font-normal text-[14px] border-green-700/40 text-green-700/80 dark:text-green-500/80 bg-green-700/10 dark:bg-green-600/20" data-testid="badge-no-connection"> <s>Account Connection</s></Badge>
            </div>
            <div className="flex flex-col sm:flex-row gap-4 justify-center mt-8">
              <Button size="lg" asChild className="text-white [&_svg]:text-white" data-testid="button-hero-cta">
                <Link href="/login">
                  <Sparkles className="h-4 w-4 mr-2" />
                  Start Free Trial
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild data-testid="button-hero-learn-more">
                <a href="#success-stories">
                  See Success Stories
                </a>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-4" data-testid="text-hero-trust">
              Trusted by 1,200+ founders and growing
            </p>
          </div>
          {SHOW_VISUALS && (
            <div className="flex justify-center" data-testid="hero-visual">
              <img src={hero_image} alt="WarmLike LinkedIn Automation" className="w-full max-w-lg rounded-lg" />
            </div>
          )}
        </div>
        <div className="mt-16 pt-8" data-testid="hero-client-logos">
          <p className="text-center text-sm text-muted-foreground mb-6">Trusted by teams at</p>
          <div className="flex flex-wrap items-center justify-center gap-8 md:gap-12 opacity-70">
            <img src={topRatedLogo} alt="Top Rated" className="h-6 md:h-7 w-auto object-contain grayscale hover:grayscale-0 transition-all" data-testid="logo-top-rated" />
            <img src={advisorsBusinessHourLogoDark} alt="Advisors Business Hour Podcast" className="h-8 md:h-10 w-auto object-contain grayscale hover:grayscale-0 transition-all" data-testid="logo-advisors-business-hour" />
            <img src={beingMarketingLogoDark} alt="Being Marketing" className="h-8 md:h-10 w-auto object-contain grayscale hover:grayscale-0 transition-all" data-testid="logo-being-marketing" />
            <img src={braveHeartsTvLogo} alt="BraveHearts TV Network" className="h-8 md:h-10 w-auto object-contain grayscale hover:grayscale-0 transition-all" data-testid="logo-bravehearts-tv" />
            <img src={_4_night} alt="Kinovarta" className="h-8 md:h-10 w-auto object-contain grayscale hover:grayscale-0 transition-all" data-testid="logo-kinovarta" />
          </div>
        </div>
      </div>
    </section>
  );
}

function UseCasesSection() {
  const useCases = [
    {
      icon: Clock,
      feeling: "Overwhelmed?",
      title: "Too busy for LinkedIn",
      description: "You have a business to run. Let us handle your LinkedIn presence while you focus on what matters most.",
      color: "yellow",
    },
    {
      icon: Sparkles,
      feeling: "Excited?",
      title: "Launching something new",
      description: "That rush of a new idea deserves an audience. We help your vision find the right people, fast.",
      color: "green",
    },
    {
      icon: Shield,
      feeling: "Worried?",
      title: "Tired of risky tactics",
      description: "Sleep soundly knowing your reputation is safe. No spam, no cold outreach, just genuine connections.",
      color: "red",
    },
    {
      icon: TrendingUp,
      feeling: "Ambitious?",
      title: "Ready to scale big",
      description: "Your growth shouldn't hit a ceiling. Multiply your reach across multiple audiences effortlessly.",
      color: "blue",
    },
    {
      icon: Users,
      feeling: "Protective?",
      title: "Value your network",
      description: "Your LinkedIn connections took years to build. We help you grow without risking what you've earned.",
      color: "green",
    },
    {
      icon: Zap,
      feeling: "Impatient?",
      title: "Need results now",
      description: "Long-term strategies are great, but you need leads today. See real engagement within days, not months.",
      color: "yellow",
    },
  ];

  return (
    <section id="use-cases" className="py-16 bg-gradient-to-b from-muted/30 to-transparent" data-testid="section-use-cases">
      <div className="max-w-7xl mx-auto px-6 md:px-8">
        <div className="text-center mb-12">
          <p className="text-sm font-medium mb-2 text-[#ef4444]" data-testid="text-use-cases-eyebrow">We know your pain</p>
          <h2 className="text-3xl md:text-4xl font-bold mb-4 text-foreground" data-testid="text-use-cases-title">Anything of the following?</h2>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">Thousands of founders and professionals follow this way</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-12">
          {useCases.map((useCase, index) => {
            const colorClasses = {
              yellow: {
                border: "border-l-yellow-500",
                bg: "bg-yellow-500/10 dark:bg-yellow-500/20",
                text: "text-yellow-600 dark:text-yellow-500",
                icon: "text-yellow-500",
              },
              green: {
                border: "border-l-green-700",
                bg: "bg-green-700/10 dark:bg-green-600/20",
                text: "text-green-700 dark:text-green-500",
                icon: "text-green-700",
              },
              red: {
                border: "border-l-red-500",
                bg: "bg-red-500/10 dark:bg-red-500/20",
                text: "text-red-600 dark:text-red-500",
                icon: "text-red-500",
              },
              blue: {
                border: "border-l-[#0d87f2]",
                bg: "bg-[#0d87f2]/10 dark:bg-[#0d87f2]/20",
                text: "text-[#0d87f2]",
                icon: "text-[#0d87f2]",
              },
            };
            const colors = colorClasses[useCase.color as keyof typeof colorClasses];
            return (
              <Card key={index} className={`hover-elevate transition-all duration-300 border-l-4 ${colors.border}`} data-testid={`card-use-case-${index}`}>
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-3 mb-2">
                    <div className={`p-2 rounded-lg ${colors.bg}`}>
                      <useCase.icon className={`h-5 w-5 ${colors.icon}`} />
                    </div>
                    <span className={`text-sm font-medium ${colors.text}`}>{useCase.feeling}</span>
                  </div>
                  <CardTitle className="text-lg text-foreground">{useCase.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-sm leading-relaxed">
                    {useCase.description}
                  </CardDescription>
                </CardContent>
              </Card>
            );
          })}
        </div>
        <div className="text-center">
          <Card className="max-w-2xl mx-auto border-2 border-[#0d87f2]/20 bg-[#0d87f2]/5 dark:bg-[#0d87f2]/10">
            <CardHeader className="pb-2">
              <CardTitle className="text-xl text-[#0d87f2]">The Good News?</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xl font-semibold text-foreground">You Don't Need a Big Budget to Get Big Results</p>
              <p className="text-muted-foreground mt-2">Start free and see the difference in just 14 days.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}

function WhatWeOfferSection() {
  const { theme } = useTheme();
  const isDarkMode = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

  return (
    <section className="py-16" data-testid="section-what-we-offer">
      <div className="max-w-7xl mx-auto px-6 md:px-8">
        <div className="text-center mb-4">
          <h2 className="text-3xl md:text-4xl font-bold mb-4 text-foreground" data-testid="text-what-we-offer-title">
            What Is WarmLike?
          </h2>
          {SHOW_VISUALS && (
            <div className="flex justify-center mt-8" data-testid="case-study-visual">
              <img src={what_is_warmlike} alt="Analytics Dashboard" className="w-full max-w-md" />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function BenefitsSection() {
  const benefits = [
    {
      icon: Shield,
      feeling: "Peace of Mind",
      title: "Your account stays safe",
      description: "Keep your personal LinkedIn pristine. Use a dedicated page and never worry about restrictions again.",
      color: "green",
    },
    {
      icon: TrendingUp,
      feeling: "Confidence",
      title: "Watch your reach multiply",
      description: "Add more pages, reach more people. Feel the momentum as your visibility grows exponentially.",
      color: "blue",
    },
    {
      icon: Sparkles,
      feeling: "Excitement",
      title: "Organic growth that compounds",
      description: "Every follow, every reaction builds on the last. Watch your network grow while you sleep.",
      color: "yellow",
    },
    {
      icon: Target,
      feeling: "Fulfillment",
      title: "Real leads, real conversations",
      description: "No more empty metrics. Wake up to genuine interest from people who want what you offer.",
      color: "red",
    },
    {
      icon: Eye,
      feeling: "Clarity",
      title: "See what's working",
      description: "Transparent analytics show exactly where your leads come from. Make decisions with confidence.",
      color: "blue",
    },
    {
      icon: Zap,
      feeling: "Freedom",
      title: "Scale without the stress",
      description: "Run campaigns for multiple pages effortlessly. Grow bigger without working harder.",
      color: "green",
    },
  ];

  return (
    <section className="pb-16" data-testid="section-benefits">
      <div className="max-w-7xl mx-auto px-6 md:px-8">
        <div className="text-center mb-12">
          <p className="text-sm font-medium text-[#0d87f2] dark:text-yellow-500 mb-2">How you'll feel</p>
          <h2 id="features" className="text-3xl md:text-4xl font-bold mb-4 scroll-mt-20 text-foreground" data-testid="text-features-title">Restless Generator of Targeted Organic Traffic</h2>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            More than features - these are the feelings our users experience every day.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {benefits.map((benefit, index) => {
            const colorClasses = {
              yellow: {
                bg: "bg-yellow-500/10 dark:bg-yellow-500/20 group-hover:bg-yellow-500/20 dark:group-hover:bg-yellow-500/30",
                border: "border-yellow-500/30",
                text: "text-yellow-600 dark:text-yellow-500",
                icon: "text-yellow-500",
              },
              green: {
                bg: "bg-green-700/10 dark:bg-green-600/20 group-hover:bg-green-700/20 dark:group-hover:bg-green-700/30",
                border: "border-green-700/30",
                text: "text-green-700 dark:text-green-500",
                icon: "text-green-700",
              },
              red: {
                bg: "bg-red-500/10 dark:bg-red-500/20 group-hover:bg-red-500/20 dark:group-hover:bg-red-500/30",
                border: "border-red-500/30",
                text: "text-red-600 dark:text-red-500",
                icon: "text-red-500",
              },
              blue: {
                bg: "bg-[#0d87f2]/10 dark:bg-[#0d87f2]/20 group-hover:bg-[#0d87f2]/20 dark:group-hover:bg-[#0d87f2]/30",
                border: "border-[#0d87f2]/30",
                text: "text-[#0d87f2]",
                icon: "text-[#0d87f2]",
              },
            };
            const colors = colorClasses[benefit.color as keyof typeof colorClasses];
            return (
              <Card key={index} className="hover-elevate transition-all duration-300 group" data-testid={`card-benefit-${index}`}>
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-3 mb-3">
                    <div className={`p-2.5 rounded-xl transition-colors ${colors.bg}`}>
                      <benefit.icon className={`h-5 w-5 ${colors.icon}`} />
                    </div>
                    <Badge variant="outline" className={`text-xs font-medium ${colors.border} ${colors.text}`}>{benefit.feeling}</Badge>
                  </div>
                  <CardTitle className="text-lg text-foreground">{benefit.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-sm leading-relaxed">
                    {benefit.description}
                  </CardDescription>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function TestimonialsSection() {
  const testimonials = [
    {
      quote: "I was skeptical at first, but within a week I had 3 qualified leads reach out to me directly. No cold outreach, no awkward DMs - just genuine interest.",
      name: "Sarah M.",
      role: "SaaS Founder",
      result: "3 qualified leads in 1 week",
      color: "blue",
    },
    {
      quote: "Finally, I can focus on building my product instead of spending hours on LinkedIn. WarmLike does the networking while I do what I love.",
      name: "Michael K.",
      role: "Tech Entrepreneur",
      result: "Saved 10+ hours per week",
      color: "yellow",
    },
    {
      quote: "The peace of mind knowing my account is safe is priceless. I tried other tools before and always worried about getting banned. Not anymore.",
      name: "Elena R.",
      role: "Marketing Consultant",
      result: "Zero account issues",
      color: "green",
    },
  ];

  return (
    <section id="success-stories" className="py-16 bg-gradient-to-b from-transparent to-muted/30" data-testid="section-testimonials">
      <div className="max-w-7xl mx-auto px-6 md:px-8">
        <div className="text-center mb-12">
          <p className="text-sm font-medium mb-2 text-[#22c55e]">Success stories</p>
          <h2 className="text-3xl md:text-4xl font-bold mb-4 text-foreground" data-testid="text-testimonials-title">
            Real People, Real Results
          </h2>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            Hear from founders who transformed their LinkedIn presence.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {testimonials.map((testimonial, index) => {
            const colorClasses = {
              yellow: {
                quote: "text-yellow-500/30",
                badge: "border-yellow-500/30 text-yellow-600 dark:text-yellow-500 bg-yellow-500/10 dark:bg-yellow-500/20",
              },
              green: {
                quote: "text-green-700/30",
                badge: "border-green-700/30 text-green-700 dark:text-green-500 bg-green-700/10 dark:bg-green-600/20",
              },
              red: {
                quote: "text-red-500/30",
                badge: "border-red-500/30 text-red-600 dark:text-red-500 bg-red-500/10 dark:bg-red-500/20",
              },
              blue: {
                quote: "text-[#0d87f2]/30",
                badge: "border-[#0d87f2]/30 text-[#0d87f2] bg-[#0d87f2]/10 dark:bg-[#0d87f2]/20",
              },
            };
            const colors = colorClasses[testimonial.color as keyof typeof colorClasses];
            return (
              <Card key={index} className="relative" data-testid={`card-testimonial-${index}`}>
                <CardHeader className="pb-2">
                  <div className={`text-4xl font-serif ${colors.quote}`}>"</div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm leading-relaxed italic text-muted-foreground">{testimonial.quote}</p>
                  <div className="pt-4 border-t">
                    <p className="font-semibold text-foreground">{testimonial.name}</p>
                    <p className="text-sm text-muted-foreground">{testimonial.role}</p>
                    <Badge className={`mt-2 ${colors.badge}`} variant="outline">
                      {testimonial.result}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function CaseStudySection() {
  return (
    <section className="py-16" id="case-study" data-testid="section-case-study">
      <div className="max-w-7xl mx-auto px-6 md:px-8">
        <div className="text-center mb-12">
          <p className="text-sm font-medium text-[#0d87f2] dark:text-white mb-2">Proof it works</p>
          <h2 className="text-3xl md:text-4xl font-bold mb-4 text-foreground" data-testid="text-case-study-title">
            From Zero to Hero in 14 Days
          </h2>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            One founder's journey from invisible to unforgettable on LinkedIn.
          </p>
        </div>

        <Card className="mb-8 border-l-4 border-l-[#0d87f2] bg-[#0d87f2]/5 dark:bg-[#0d87f2]/10" data-testid="card-case-study-story">
          <CardContent className="py-6">
            <p className="text-lg italic text-muted-foreground">
              "Two weeks ago, I was posting into the void. Today, I wake up to connection requests from my ideal customers. The feeling of momentum is incredible."
            </p>
            <p className="mt-4 font-semibold text-foreground">- A WarmLike Early Adopter</p>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="hover-elevate" data-testid="card-case-study-visibility">
            <CardHeader>
              <div className="flex items-center gap-2 mb-2">
                <Eye className="h-5 w-5 text-yellow-500" />
                <CardTitle className="text-xl text-foreground">Seen Everywhere</CardTitle>
              </div>
              <CardDescription>Your brand in front of the right people, daily</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="font-bold text-yellow-600 dark:text-yellow-500 text-3xl">125M+</p>
                  <p className="text-sm text-muted-foreground">Daily Views</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-yellow-600 dark:text-yellow-500 text-3xl">~$0.20</p>
                  <p className="text-sm text-muted-foreground">Cost per 1K</p>
                </div>
              </div>
              <div className="pt-4 border-t">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-sm font-medium text-foreground">Compared to LinkedIn Adsâ„¢</span>
                  <span className="text-lg font-bold text-yellow-600 dark:text-yellow-500">50x cheaper</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">Combined impressions across target audience feeds</p>
              </div>
            </CardContent>
          </Card>

          <Card className="hover-elevate" data-testid="card-case-study-results">
            <CardHeader>
              <div className="flex items-center gap-2 mb-2">
                <Target className="h-5 w-5 text-green-700" />
                <CardTitle className="text-xl text-foreground">Leads That Matter</CardTitle>
              </div>
              <CardDescription>Real potential prospects reaching out to you</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="font-bold text-green-700 dark:text-green-500 text-3xl">20+</p>
                  <p className="text-sm text-muted-foreground">Inbound Leads</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-green-700 dark:text-green-500 text-3xl">3000+</p>
                  <p className="text-sm text-muted-foreground">Unique Visitors</p>
                </div>
              </div>
              <div className="pt-4 border-t">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-sm font-medium text-foreground">Cost per lead</span>
                  <span className="text-lg font-bold text-green-700 dark:text-green-500">$5</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">vs. $200+ with traditional LinkedIn Adsâ„¢</p>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 hover-elevate" data-testid="card-case-study-engagement">
            <CardHeader>
              <div className="flex items-center gap-2 mb-2">
                <TrendingUp className="h-5 w-5 text-[#0d87f2]" />
                <CardTitle className="text-xl text-foreground">The Snowball Effect</CardTitle>
              </div>
              <CardDescription>Organic growth that compounds over time</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
                <div className="p-4 rounded-lg bg-[#0d87f2]/10 dark:bg-[#0d87f2]/20">
                  <p className="font-bold text-[#0d87f2] text-2xl md:text-3xl">2,697</p>
                  <p className="text-sm text-muted-foreground mt-1">Impressions</p>
                </div>
                <div className="p-4 rounded-lg bg-yellow-500/10 dark:bg-yellow-500/20">
                  <p className="font-bold text-yellow-600 dark:text-yellow-500 text-2xl md:text-3xl">154</p>
                  <p className="text-sm text-muted-foreground mt-1">Reactions</p>
                </div>
                <div className="p-4 rounded-lg bg-green-700/10 dark:bg-green-600/20">
                  <p className="font-bold text-green-700 dark:text-green-500 text-2xl md:text-3xl">7</p>
                  <p className="text-sm text-muted-foreground mt-1">Comments</p>
                </div>
                <div className="p-4 rounded-lg bg-red-500/10 dark:bg-red-500/20">
                  <p className="font-bold text-red-600 dark:text-red-500 text-2xl md:text-3xl">4</p>
                  <p className="text-sm text-muted-foreground mt-1">Reposts</p>
                </div>
              </div>
              <p className="text-center text-sm text-muted-foreground mt-6">
                And this was just the beginning - growth accelerates as your network expands.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}

function PricingSection() {
  const plans = [
    {
      id: "personal",
      name: "Personal Plan",
      price: "$49",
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

  return (
    <section id="pricing" className="py-16" data-testid="section-pricing">
      <div className="max-w-7xl mx-auto px-6 md:px-8">
        <div className="text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-bold mb-4 text-foreground" data-testid="text-pricing-title">
            Simple & Transparent Pricing
          </h2>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            Choose the plan that fits your needs. No hidden fees, cancel anytime.
          </p>
          <p className="text-sm text-green-700 dark:text-green-500 max-w-xl mx-auto mt-2">+5% off discount per each extra subscription: min $25/mo for 'Profile/Page Campaigns' Plan, min $50/mo for 'Safe Page-Only Campaigns' Plan</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {plans.map((plan) => (
            <div key={plan.id} className={`flex flex-col ${plan.isCustom ? 'lg:col-span-3' : ''}`}>
              <div className="flex justify-center">
                <Badge variant="default" className={`text-sm px-4 py-2 text-white rounded-b-none ${!plan.isCustom ? 'min-w-[130px] justify-center' : ''} ${plan.id === 'rented' ? 'bg-[#16a34a] hover:bg-[#16a34a]' : plan.id === 'onetime' ? 'bg-[#dc2626] hover:bg-[#dc2626]' : plan.id === 'custom' ? 'bg-[#ca8a04] hover:bg-[#ca8a04]' : 'bg-[#0d87f2] hover:bg-[#0d87f2]'}`} data-testid={`badge-safe-${plan.id}`}>
                  <Shield className="h-3 w-3 mr-1" />
                  {plan.safetyLabel}
                </Badge>
              </div>
              <Card data-testid={`card-plan-${plan.id}`} className={`flex flex-col flex-1 border-2 ${plan.id === 'rented' ? 'border-[#16a34a]' : plan.id === 'onetime' ? 'border-[#dc2626]' : plan.id === 'custom' ? 'border-[#ca8a04]' : 'border-[#0d87f2]'}`}>
                <CardHeader>
                  <CardTitle className="text-xl">{plan.name}</CardTitle>
                  <CardDescription>{plan.description}</CardDescription>
                  <div className="mt-4">
                    <span className="text-4xl font-bold">{plan.price}</span>
                    <span className="text-muted-foreground">/{plan.period}</span>
                  </div>
                </CardHeader>
                <CardContent className="flex-1">
                  <ul className={`space-y-3 ${plan.isCustom ? 'lg:grid lg:grid-cols-3 lg:gap-x-8 lg:gap-y-3 lg:space-y-0' : ''}`}>
                    {plan.features.map((feature, index) => (
                      <li key={index} className="flex items-start gap-2 text-sm">
                        <Check className="h-4 w-4 mt-0.5 text-primary flex-shrink-0" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
                <CardFooter className="flex flex-col gap-2 mt-auto">
                  {plan.isCustom ? (
                    <Button
                      className="w-full"
                      variant="outline"
                      onClick={() => window.open('mai' + 'lto:' + 'human' + '@' + 'warmlike' + '.com?subject=Custom%20Enterprise%20Plan%20Inquiry', '_blank')}
                      data-testid="button-contact-custom-landing"
                    >
                      <Mail className="h-4 w-4 mr-2" />
                      Contact Us
                    </Button>
                  ) : (
                    <>
                      <Button
                        className="w-full text-white [&_svg]:text-white"
                        asChild
                        data-testid={`button-subscribe-${plan.id}`}
                      >
                        <Link href="/login">
                          {plan.id === "owned" ? "Start 14-Day Free Trial" :
                            plan.id === "rented" ? "Subscribe Now" :
                              plan.id === "onetime" ? "Subscribe Now" : "Subscribe Now"}
                        </Link>
                      </Button>
                      <p className={`text-xs text-muted-foreground text-center h-4 ${plan.hasTrial ? '' : 'invisible'}`}>
                        Cancel anytime. Credit card required.
                      </p>
                    </>
                  )}
                </CardFooter>
              </Card>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function HowItWorksFlowSection() {
  return (
    <section id="how-it-works" className="py-16 bg-muted/30" data-testid="section-how-it-works-flow">
      <div className="max-w-7xl mx-auto px-6 md:px-8">
        <div className="text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-bold mb-4 text-foreground" data-testid="text-how-it-works-flow-title">
            How It Works
          </h2>
        </div>
        <div className="max-w-3xl mx-auto">
          <div className="space-y-8">
            <Card className="border-l-4 border-l-[#0d87f2]" data-testid="card-flow-step-1">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
                <CardTitle className="text-xl text-foreground">START: Connect or rent LinkedIn acc</CardTitle>
                <Building2 className="h-8 w-8 text-[#0d87f2]" />
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">Choose whether you boost your profile or page</p>
              </CardContent>
            </Card>

            <div className="flex justify-center">
              <div className="h-8 w-0.5 bg-yellow-500"></div>
            </div>

            <Card className="border-l-4 border-l-yellow-500" data-testid="card-flow-step-2">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
                <CardTitle className="text-xl text-foreground">Initial Prospects Reach (1000+/day)</CardTitle>
                <Sparkles className="h-8 w-8 text-yellow-500" />
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">WarmLike react to your prospects posts</p>
              </CardContent>
            </Card>

            <div className="flex justify-center">
              <div className="h-8 w-0.5 bg-red-500"></div>
            </div>

            <Card className="border-l-4 border-l-red-500" data-testid="card-flow-step-3">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
                <CardTitle className="text-xl text-foreground">Reactions Displayed on Followers' Feeds</CardTitle>
                <Eye className="h-8 w-8 text-red-500" />
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">Visibility boost creates organic growth loop</p>
              </CardContent>
            </Card>

            <div className="flex justify-center">
              <div className="h-8 w-0.5 bg-green-700"></div>
            </div>

            <Card className="border-l-4 border-l-green-700" data-testid="card-flow-step-4">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
                <CardTitle className="text-xl text-foreground">Organic Growth & Inbound Leads</CardTitle>
                <TrendingUp className="h-8 w-8 text-green-700" />
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">Followers grow, website traffic increases, leads convert</p>
              </CardContent>
            </Card>

            <div className="flex justify-center">
              <div className="h-8 w-0.5 bg-[#0d87f2]"></div>
            </div>

            <Card className="border-l-4 border-l-[#0d87f2]" data-testid="card-flow-step-5">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
                <CardTitle className="text-xl text-foreground">Analyze & Scale with More Pages</CardTitle>
                <LineChart className="h-8 w-8 text-[#0d87f2]" />
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">Track results and multiply your reach</p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </section>
  );
}

function AffiliateSection() {
  return (
    <section className="py-20 bg-muted/50" id="affiliate" data-testid="section-affiliate">
      <div className="max-w-4xl mx-auto px-6 md:px-8 text-center space-y-8">
        <h2 className="text-3xl md:text-4xl font-bold text-foreground" data-testid="text-affiliate-title">
          3-Tier Affiliate Program
        </h2>
        <p className="text-xl text-muted-foreground max-w-2xl mx-auto" data-testid="text-affiliate-description">
          Earn lifetime commissions on 3 levels when your referrals subscribe - and when their referrals subscribe too.
        </p>

        <div className="grid gap-6 md:grid-cols-3 mt-8">
          <Card className="border-2 border-amber-400/50 bg-amber-50/50 dark:bg-amber-900/10" data-testid="card-affiliate-commission-1">
            <CardHeader className="pb-2">
              <CardTitle className="text-4xl font-bold text-amber-600 dark:text-amber-400">15%</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="font-medium">Level 1</p>
              <p className="text-sm text-muted-foreground">Direct referrals - users who sign up with your link</p>
            </CardContent>
          </Card>

          <Card className="border-2 border-blue-400/50 bg-blue-50/50 dark:bg-blue-900/10" data-testid="card-affiliate-commission-2">
            <CardHeader className="pb-2">
              <CardTitle className="text-4xl font-bold text-blue-600 dark:text-blue-400">10%</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="font-medium">Level 2</p>
              <p className="text-sm text-muted-foreground">Your referrals' referrals - second generation</p>
            </CardContent>
          </Card>

          <Card className="border-2 border-gray-300/50 bg-gray-50/50 dark:bg-gray-800/30" data-testid="card-affiliate-commission-3">
            <CardHeader className="pb-2">
              <CardTitle className="text-4xl font-bold text-gray-600 dark:text-gray-400">5%</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="font-medium">Level 3</p>
              <p className="text-sm text-muted-foreground">Third generation referrals - three levels deep</p>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col sm:flex-row gap-4 justify-center items-center pt-4">
          <Button size="lg" asChild className="bg-gradient-to-r from-[#0d87f2] to-[#0077b5] text-white [&_svg]:text-white" data-testid="button-affiliate-join">
            <Link href="/affiliate">
              <TrendingUp className="h-4 w-4 mr-2" />
              Become an Affiliate
            </Link>
          </Button>
        </div>

        <p className="text-sm text-muted-foreground" data-testid="text-affiliate-note">
          No subscription required. Earn on all 3 levels, for life.
        </p>
      </div>
    </section>
  );
}

function FinalCTASection() {
  return (
    <section className="py-20 bg-gradient-to-br from-[#0d87f2] to-[#004182] text-white relative overflow-hidden" data-testid="section-final-cta">
      <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCA2MCA2MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZyBmaWxsPSJub25lIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPjxnIGZpbGw9IiNmZmZmZmYiIGZpbGwtb3BhY2l0eT0iMC4wMyI+PGNpcmNsZSBjeD0iMzAiIGN5PSIzMCIgcj0iMiIvPjwvZz48L2c+PC9zdmc+')] opacity-50" />
      <div className="max-w-4xl mx-auto px-6 md:px-8 text-center space-y-8 relative z-10">
        <h2 className="text-3xl md:text-4xl font-bold" data-testid="text-final-cta-title">
          Your Future Self Will Thank You
        </h2>
        <p className="text-xl opacity-90 max-w-2xl mx-auto" data-testid="text-final-cta-description">
          Imagine waking up to warm leads, growing connections, and a thriving LinkedIn presence - all while you focus on what you love.
        </p>
        <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
          <Button size="lg" variant="secondary" asChild className="bg-white hover:bg-gray-100 text-[#0d87f2] [&_svg]:text-[#0d87f2] font-semibold" data-testid="button-final-cta">
            <Link href="/login">
              <Sparkles className="h-4 w-4 mr-2" />
              Start Your Free Trial
            </Link>
          </Button>
        </div>
        <div className="flex flex-wrap gap-6 justify-center items-center pt-4 text-sm opacity-80">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4" />
            <span>100% Safe</span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4" />
            <span>Setup in 5 minutes</span>
          </div>
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4" />
            <span>Cancel anytime</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="py-12 border-t" data-testid="section-footer">
      <div className="max-w-7xl mx-auto px-6 md:px-8">
        <div className="grid grid-cols-[1.5fr_1fr] md:grid-cols-[2.05fr_1.0fr_1.4fr_1.1fr] gap-8">
          <div className="space-y-4">
            <h3 className="font-semibold text-lg text-foreground">WarmLike</h3>
            <p className="text-muted-foreground pt-[0px] pb-[0px] text-[12px] text-justify mt-[20px] mb-[20px] md:pr-48">LinkedInÂ® and LinkedIn Adsâ„¢ are registered trademarks of LinkedIn Corporation or its affiliates. The use of those trademarks in connection with WarmLike web app does not signify any affiliation with or endorsement by LinkedIn.</p>
          </div>
          <div className="space-y-4">
            <h4 className="font-semibold text-foreground">Product</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li><a href="#top" className="hover-elevate">How it works</a></li>
              <li><a href="#use-cases" className="hover-elevate">Use Cases</a></li>
              <li><a href="#features" className="hover-elevate">Features</a></li>
              <li><a href="#case-study" className="hover-elevate">Case Study</a></li>
              <li><a href="#pricing" className="hover-elevate">Pricing</a></li>
            </ul>
          </div>
          <div className="space-y-4">
            <h4 className="font-semibold text-foreground">Why safe?</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>No spam</li>
              <li>No outreach</li>
              <li>No risky automation</li>
              <li>No account connection</li>
              <li>No personal brand required</li>
            </ul>
          </div>
          <div className="space-y-4">
            <h4 className="font-semibold text-foreground">Company</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li><a href="/privacy" className="hover-elevate">Privacy Policy</a></li>
              <li><a href="/terms" className="hover-elevate">Terms of Service</a></li>
              <li><a href="#affiliate" className="hover-elevate">Affiliate Program</a></li>
              <li><a href="https://www.linkedin.com/company/warmlike/" target="_blank" rel="noopener noreferrer" className="hover-elevate">LinkedIn</a></li>
              <li><a href="#" onClick={(e) => { e.preventDefault(); window.open('mai' + 'lto:' + 'human' + '@' + 'warmlike' + '.com', '_blank'); }} className="hover-elevate cursor-pointer">Email Us</a></li>
            </ul>
          </div>
        </div>
        <div className="mt-12 pt-8 border-t text-center text-sm text-muted-foreground">
          <p>Â© {new Date().getFullYear()} WarmLike. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}

function FixedHeader() {
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    const handleScroll = () => {
      // Hide fixed header when sticky menu appears (after 100px)
      setIsVisible(window.scrollY <= 100);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  if (!isVisible) return null;

  return (
    <>
      <div className="fixed top-6 left-6 z-40">
        <div className="flex items-end">
          <img src={warmlike_logo} alt="" className="h-12 w-12 rounded-full pt-[0px] pb-[0px] mt-[-4px] mb-[-4px]" />
          <span className="text-2xl font-bold -ml-2 text-[#0a6cc2]">armLike</span>
        </div>
      </div>
      <div className="fixed top-6 right-6 z-40 flex items-center gap-3">
        <ThemeToggle />
        <Button asChild className="text-white [&_svg]:text-white" data-testid="button-fixed-get-started">
          <Link href="/login">Get Started</Link>
        </Button>
      </div>
    </>
  );
}

export default function Landing() {
  return (
    <div id="top" className="min-h-screen">
      <ScrollIndicator />
      <StickyMenu />
      <FixedHeader />

      {/* Animated "How It Works" sections at top */}
      <AnimatedHeroSection />
      <AnimatedStep1Section />
      <AnimatedStep2Section />
      <AnimatedStep3Section />
      <AnimatedStep4Section />
      <AnimatedStep5Section />
      <AnimatedFinalCTA />

      {/* Original landing page content */}
      <HeroSection />
      <UseCasesSection />
      <WhatWeOfferSection />
      <BenefitsSection />
      <TestimonialsSection />
      <CaseStudySection />
      <HowItWorksFlowSection />
      <PricingSection />
      <AffiliateSection />
      <FinalCTASection />
      <Footer />
    </div>
  );
}


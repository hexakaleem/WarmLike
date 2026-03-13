import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/theme-toggle";
import { 
  ThumbsUp, 
  Heart, 
  Lightbulb, 
  PartyPopper, 
  HandMetal,
  Search,
  Filter,
  Users,
  Eye,
  TrendingUp,
  MessageCircle,
  UserPlus,
  ExternalLink,
  Share2,
  BarChart3,
  Sparkles,
  ChevronDown,
  ArrowRight,
  Target,
  Globe,
  Shield,
  Send
} from "lucide-react";
import warmlike_logo from "@assets/warmlike-logo.png";
import top_rated_logo from "@assets/top-rated_logo_copy_1767055091163.png";
import linkedin_reactions from "@assets/Screenshot_2025-12-30_at_1.44.29_1767055694236.png";

function useInView(ref: React.RefObject<HTMLElement>, options = { threshold: 0.2 }) {
  const [isInView, setIsInView] = useState(false);
  
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsInView(true);
        }
      },
      { threshold: options.threshold }
    );
    
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, options.threshold]);
  
  return isInView;
}

function ScrollIndicator() {
  const [scrollProgress, setScrollProgress] = useState(0);
  
  useEffect(() => {
    const handleScroll = () => {
      const totalHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = (window.scrollY / totalHeight) * 100;
      setScrollProgress(progress);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);
  
  return (
    <div className="fixed top-0 left-0 w-full h-1 bg-muted z-[60]">
      <div 
        className="h-full bg-gradient-to-r from-[#0d87f2] to-[#0077b5] transition-all duration-100"
        style={{ width: `${scrollProgress}%` }}
      />
    </div>
  );
}

function AnimatedSection({ children, className = "", delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref);
  
  return (
    <div
      ref={ref}
      className={`transition-all duration-700 ease-out ${className}`}
      style={{
        opacity: isInView ? 1 : 0,
        transform: isInView ? 'translateY(0)' : 'translateY(40px)',
        transitionDelay: `${delay}ms`
      }}
    >
      {children}
    </div>
  );
}

function StaticHeroSection() {
  return (
    <section 
      className="min-h-screen flex flex-col items-center justify-center relative px-6"
      data-testid="hero-static"
    >
      <div className="text-center max-w-4xl mx-auto space-y-8">
        <div className="flex flex-wrap gap-3 justify-center mb-6">
          <Badge variant="outline" className="font-normal text-[14px] border-red-400/40 text-red-700/80 dark:text-red-400/80 bg-red-500/10 dark:bg-red-500/15">
            <s>Outbound Outreach or SPAM</s>
          </Badge>
          <Badge variant="outline" className="font-normal text-[14px] border-yellow-400/40 text-yellow-700/80 dark:text-yellow-400/80 bg-yellow-500/10 dark:bg-yellow-500/15">
            <s>Pods or Violations</s>
          </Badge>
          <Badge variant="outline" className="font-normal text-[14px] border-green-700/40 text-green-700/80 dark:text-green-500/80 bg-green-700/10 dark:bg-green-600/20">
            <s>Account Connection</s>
          </Badge>
        </div>
        
        <h1 className="text-[26px] sm:text-4xl md:text-6xl lg:text-7xl font-bold text-foreground leading-tight">
          <span className="text-[#0d87f2]">LinkedIn<sup>Â©</sup> Organic Traffic</span>
          <br />for Your Profiles or Pages
        </h1>
        
        <p className="text-xl md:text-2xl text-muted-foreground max-w-2xl mx-auto">See how a flow of auto reactions (but never AI comments) boost exponential growth of inbound traffic, leads & sales.</p>
        
        <div className="flex flex-col sm:flex-row gap-4 justify-center items-center pt-4">
          <Button size="lg" asChild className="text-white [&_svg]:text-white" data-testid="button-hero-start-trial">
            <Link href="/login">
              Start Free Trial
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild data-testid="button-hero-see-how">
            <a href="#mechanism">
              See How It Works
              <ChevronDown className="ml-2 h-4 w-4" />
            </a>
          </Button>
        </div>
      </div>
      <div className="absolute bottom-12 left-6">
        <div className="flex flex-col items-center gap-2 text-muted-foreground">
          <span className="text-sm">Scroll to discover</span>
          <ChevronDown className="h-5 w-5" />
        </div>
      </div>
      <div className="absolute bottom-12 right-6">
        <div className="flex flex-col items-center gap-2 text-muted-foreground">
          <span className="text-sm">Scroll to discover</span>
          <ChevronDown className="h-5 w-5" />
        </div>
      </div>
    </section>
  );
}

function LinkedInPostMockup({ author, content, company, reactions = 0, highlight = false, avatar, comments = 3 }: { 
  author: string; 
  content: string; 
  company: string;
  reactions?: number;
  highlight?: boolean;
  avatar?: string;
  comments?: number;
}) {
  return (
    <div className={`bg-card border rounded-lg p-4 shadow-sm max-w-md w-full ${highlight ? 'ring-2 ring-[#0d87f2]' : ''}`}>
      <div className="flex items-start gap-3 mb-3">
        {avatar ? (
          <img src={avatar} alt="" className="w-12 h-12 rounded-full object-cover" />
        ) : (
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#0d87f2] to-[#004182] flex items-center justify-center text-white font-bold">
            {author[0]}
          </div>
        )}
        <div className="flex-1">
          <p className="font-semibold text-foreground text-sm">{author}</p>
          <p className="text-xs text-muted-foreground">{company}</p>
          <p className="text-xs text-muted-foreground">2h ago</p>
        </div>
      </div>
      <p className="text-sm text-foreground mb-4 line-clamp-3">{content}</p>
      <div className="flex items-center justify-between pt-3 border-t">
        <div className="flex items-center gap-1">
          <div className="flex -space-x-1">
            <div className="w-5 h-5 rounded-full bg-[#0d87f2] flex items-center justify-center">
              <ThumbsUp className="w-3 h-3 text-white" />
            </div>
            <div className="w-5 h-5 rounded-full bg-red-500 flex items-center justify-center">
              <Heart className="w-3 h-3 text-white" />
            </div>
            <div className="w-5 h-5 rounded-full bg-yellow-500 flex items-center justify-center">
              <Lightbulb className="w-3 h-3 text-white" />
            </div>
          </div>
          <span className="text-xs text-muted-foreground ml-1">{reactions}</span>
        </div>
        <div className="flex gap-4 text-xs text-muted-foreground">
          <span>{comments} comments</span>
        </div>
      </div>
    </div>
  );
}

function StaticStep1Section() {
  const keywords = ["Marketing", "SaaS", "AI", "Startup", "B2B", "Growth"];
  const filters = ["CEO", "Founder", "CMO", "VP Sales"];
  
  return (
    <section className="min-h-screen flex items-center py-20 px-6" id="mechanism">
      <div className="max-w-6xl mx-auto w-full">
        <div className="text-center mb-16">
          <Badge variant="outline" className="mb-4">
            <Search className="h-3 w-3 mr-2" />
            Step 1
          </Badge>
          <h2 className="text-3xl md:text-5xl font-bold text-foreground mb-4">Your Prospects â‡ Their Moment </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">Forget about your prospect LinkedInÂ© profiles list. Build a Posts Feed. While it should represent a wide enough audience, its frequent posts should contain signs of relevant (and not irrelevant) considerations.</p>
        </div>
        
        <div className="grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <Card className="p-6 bg-card/50 backdrop-blur">
              <div className="space-y-6">
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Target className="h-5 w-5 text-[#0d87f2]" />
                    <h3 className="font-semibold text-foreground">Keywords</h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {keywords.map((keyword) => (
                      <Badge key={keyword} variant="secondary">
                        {keyword}
                      </Badge>
                    ))}
                  </div>
                </div>
                
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Filter className="h-5 w-5 text-[#0d87f2]" />
                    <h3 className="font-semibold text-foreground">Job Titles</h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {filters.map((filter) => (
                      <Badge key={filter} variant="outline">
                        {filter}
                      </Badge>
                    ))}
                  </div>
                </div>
                
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Globe className="h-5 w-5 text-[#0d87f2]" />
                    <h3 className="font-semibold text-foreground">Locations</h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {["United States", "Europe", "UK"].map((loc) => (
                      <Badge key={loc} variant="outline">
                        {loc}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            </Card>
          </div>
          
          <div className="overflow-visible">
            <div className="relative overflow-visible inline-block">
              <LinkedInPostMockup 
                author="Sarah Chen"
                company="Marketing Manager at BrightPath"
                content="Trying out a new approach to lead gen this quarter. Focusing on content that actually helps our audience instead of pure promo. Early results look promising..."
                reactions={12}
                highlight={true}
                avatar="https://images.unsplash.com/photo-1628327330818-39c262dd950a?w=200&h=200&fit=crop&crop=face"
              />
              <div className="absolute -top-4 right-2 sm:-right-4 bg-green-700 text-white px-3 py-1 rounded-full text-sm font-medium shadow-lg">
                Match!
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function StaticStep2Section() {
  return (
    <section className="min-h-screen flex items-center py-20 px-6 bg-muted/30">
      <div className="max-w-6xl mx-auto w-full">
        <div className="text-center mb-16">
          <Badge variant="outline" className="mb-4">
            <ThumbsUp className="h-3 w-3 mr-2" />
            Step 2
          </Badge>
          <h2 className="text-3xl md:text-5xl font-bold text-foreground mb-4">
            Automated Authentic Reactions
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">WarmLike reacts to targeted posts on behalf of your LinkedIn pages or profiles. Natural, human-like timing.</p>
        </div>
        
        <div className="grid lg:grid-cols-2 gap-12 items-center">
          <div className="order-2 lg:order-1">
            <div className="relative">
              <LinkedInPostMockup 
                author="Michael Roberts"
                company="Founder at ScaleUp Labs"
                content="Here's what 10 years of building startups taught me about product-market fit. Thread incoming..."
                reactions={157}
                avatar="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&h=200&fit=crop&crop=face"
                comments={5}
              />
              
              <div className="absolute -bottom-4 left-2 sm:-left-4 bg-card border rounded-lg p-3 shadow-lg">
                <div className="flex items-center gap-2">
                  <img src={warmlike_logo} alt="" className="w-8 h-8 rounded-full" />
                  <div>
                    <p className="text-xs font-medium text-foreground">Your Page</p>
                    <p className="text-xs text-muted-foreground">reacted with Like</p>
                  </div>
                  <ThumbsUp className="w-4 h-4 text-[#0d87f2]" />
                </div>
              </div>
            </div>
          </div>
          
          <div className="order-1 lg:order-2">
            <Card className="p-6 bg-card/50 backdrop-blur">
              <h3 className="font-semibold text-foreground mb-6">Available Reactions</h3>
              <div>
                <img src={linkedin_reactions} alt="LinkedIn reactions: Like, Celebrate, Support, Funny, Love, Insightful, Curious" className="w-full rounded-lg" />
              </div>
              
              <div className="mt-8 p-4 bg-muted/50 rounded-lg">
                <div className="flex items-center gap-2 mb-2">
                  <Shield className="h-4 w-4 text-green-700" />
                  <span className="text-sm font-medium text-foreground">Human-like Behavior</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Random delays between 5-60 seconds. Natural reaction patterns. No spam detection triggers.
                </p>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </section>
  );
}

function StaticStep3Section() {
  const notifications = [
    { name: "Some Great Offer (page)", action: "liked your post", time: "Just now", avatar: top_rated_logo, isPage: true },
    { name: "Some Relevant Expert (profile)", action: "reacted to your post", time: "2m ago", avatar: "https://randomuser.me/api/portraits/women/88.jpg", isPage: false },
    { name: "Some Expert Product (page)", action: "celebrated your post", time: "5m ago", avatar: warmlike_logo, isPage: true },
  ];
  
  return (
    <section className="min-h-screen flex items-center py-20 px-6">
      <div className="max-w-6xl mx-auto w-full">
        <div className="text-center mb-16">
          <Badge variant="outline" className="mb-4">
            <Eye className="h-3 w-3 mr-2" />
            Step 3
          </Badge>
          <h2 className="text-3xl md:text-5xl font-bold text-foreground mb-4">You Get Noticed</h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Post authors and their connections see your reactions. They visit your page and profile out of curiosity.
          </p>
        </div>
        
        <div className="grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <Card className="p-6 bg-card/50 backdrop-blur overflow-visible">
              <h3 className="font-semibold text-foreground mb-4">Notification Feed</h3>
              
              <div className="space-y-3">
                {notifications.map((notification, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg hover-elevate cursor-pointer"
                  >
                    <img src={notification.avatar} alt="" className={`w-10 h-10 object-cover ${notification.isPage ? 'rounded-lg' : 'rounded-full'}`} />
                    <div className="flex-1">
                      <p className="text-sm">
                        <span className="font-medium text-foreground">{notification.name}</span>
                        <span className="text-muted-foreground"> {notification.action}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">{notification.time}</p>
                    </div>
                    <ThumbsUp className="w-4 h-4 text-[#0d87f2]" />
                  </div>
                ))}
              </div>
              
              <div className="mt-4 p-3 border-2 border-dashed border-[#0d87f2]/30 rounded-lg text-center">
                <p className="text-sm text-[#0d87f2]">
                  <Eye className="w-4 h-4 inline mr-1" />
                  They click to see who you are...
                </p>
              </div>
            </Card>
          </div>
          
          <div>
            <div className="relative">
              <Card className="p-6 bg-card border-2 border-[#0d87f2]/30">
                <div className="flex items-start gap-4 mb-4">
                  <img src={warmlike_logo} alt="" className="w-16 h-16 rounded-lg" />
                  <div>
                    <h3 className="font-bold text-foreground text-lg">Something Irresistible</h3>
                    <p className="text-sm text-muted-foreground">B2C and B2B</p>
                    <p className="text-xs text-muted-foreground">12,847 followers</p>
                  </div>
                </div>
                
                <p className="text-sm text-muted-foreground mb-4">120 tagline symbols for your pitch and call to action. Enough to mention unique sales points and invite to connect.</p>
                
                <div className="flex gap-2">
                  <Button size="sm" className="text-white">
                    <UserPlus className="w-3 h-3 mr-1" />
                    Follow
                  </Button>
                  <Button size="sm" className="text-white">
                    <Send className="w-3 h-3 mr-1" />
                    Message
                  </Button>
                  <Button size="sm" variant="outline">
                    <ExternalLink className="w-3 h-3 mr-1" />
                    Free Trial
                  </Button>
                </div>
              </Card>
              
              <div className="absolute -top-4 right-2 sm:-right-4 bg-green-700 text-white px-3 py-1 rounded-full text-sm font-medium shadow-lg">
                +1 visitor
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function StaticStep4Section() {
  const actions = [
    { icon: UserPlus, label: "Follow", color: "bg-[#0d87f2]", count: "+5" },
    { icon: ThumbsUp, label: "Like Posts", color: "bg-green-700", count: "+12" },
    { icon: Send, label: "Messages", color: "bg-yellow-500", count: "+3" },
    { icon: ExternalLink, label: "Visit Website", color: "bg-red-500", count: "+8" },
  ];
  
  return (
    <section className="min-h-screen flex items-center py-20 px-6 bg-muted/30">
      <div className="max-w-6xl mx-auto w-full">
        <div className="text-center mb-16">
          <Badge variant="outline" className="mb-4">
            <TrendingUp className="h-3 w-3 mr-2" />
            Step 4
          </Badge>
          <h2 className="text-3xl md:text-5xl font-bold text-foreground mb-4">
            Engagement Multiplies
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Visitors become followers. They like your posts, comment, send messages, and click your website link.
          </p>
        </div>
        
        <div className="grid md:grid-cols-4 gap-6 mb-12">
          {actions.map((action) => (
            <Card key={action.label} className="p-6 text-center hover-elevate">
              <div className={`w-16 h-16 rounded-full ${action.color} flex items-center justify-center mx-auto mb-4`}>
                <action.icon className="w-8 h-8 text-white" />
              </div>
              <h3 className="font-semibold text-foreground mb-1">{action.label}</h3>
              <p className="text-2xl font-bold text-[#0d87f2]">
                {action.count}
              </p>
              <p className="text-xs text-muted-foreground">per day</p>
            </Card>
          ))}
        </div>
        
        <Card className="p-6 bg-gradient-to-r from-[#0d87f2]/10 to-[#004182]/10 border-[#0d87f2]/30">
          <div className="flex items-center justify-center gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-[#0d87f2]" />
              <span className="text-sm text-foreground">Inbound messages from prospects</span>
            </div>
            <ArrowRight className="w-4 h-4 text-muted-foreground hidden sm:block" />
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-green-700" />
              <span className="text-sm text-foreground">Warm leads ready to talk</span>
            </div>
            <ArrowRight className="w-4 h-4 text-muted-foreground hidden sm:block" />
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-red-500" />
              <span className="text-sm text-foreground">Sales without cold outreach</span>
            </div>
          </div>
        </Card>
      </div>
    </section>
  );
}

function Step5Section() {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref);
  
  const stats = [
    { value: "125M+", label: "Impressions Generated", icon: BarChart3, color: "text-[#0d87f2]", bgColor: "bg-[#0d87f2]/20" },
    { value: "3000+", label: "Profile Visitors", icon: Eye, color: "text-green-700", bgColor: "bg-green-700/20" },
    { value: "20+", label: "Inbound Leads", icon: TrendingUp, color: "text-red-500", bgColor: "bg-red-500/20" },
  ];
  
  return (
    <section ref={ref} className="min-h-screen flex items-center py-20 px-6">
      <div className="max-w-6xl mx-auto w-full">
        <AnimatedSection className="text-center mb-16">
          <Badge variant="outline" className="mb-4">
            <Share2 className="h-3 w-3 mr-2" />
            Step 5
          </Badge>
          <h2 className="text-3xl md:text-5xl font-bold text-foreground mb-4">
            The Snowball Effect
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Their followers see their activity. Your visibility compounds exponentially. The growth never stops.
          </p>
        </AnimatedSection>
        
        <AnimatedSection delay={200}>
          <Card className="p-8 bg-card/50 backdrop-blur max-w-4xl mx-auto">
            <div className="grid md:grid-cols-3 gap-8 text-center">
              {stats.map((stat, i) => (
                <div 
                  key={stat.label}
                  className="transition-all duration-700"
                  style={{
                    opacity: isInView ? 1 : 0,
                    transform: isInView ? 'translateY(0)' : 'translateY(20px)',
                    transitionDelay: `${500 + i * 200}ms`
                  }}
                >
                  <div className={`w-16 h-16 rounded-full ${stat.bgColor} flex items-center justify-center mx-auto mb-4`}>
                    <stat.icon className={`w-8 h-8 ${stat.color}`} />
                  </div>
                  <p className={`text-4xl font-bold ${stat.color} mb-2`}>{stat.value}</p>
                  <p className="text-sm text-muted-foreground">{stat.label}</p>
                </div>
              ))}
            </div>
            
            <div 
              className="mt-8 p-6 bg-muted/50 rounded-lg transition-all duration-700"
              style={{
                opacity: isInView ? 1 : 0,
                transitionDelay: '1200ms'
              }}
            >
              <div className="flex items-center justify-center gap-3 flex-wrap">
                <Share2 className="w-5 h-5 text-[#0d87f2]" />
                <span className="text-sm text-foreground">
                  Every reaction creates ripples through LinkedIn's algorithm, 
                  exposing your brand to thousands of new potential customers.
                </span>
              </div>
            </div>
          </Card>
        </AnimatedSection>
      </div>
    </section>
  );
}

function FinalCTA() {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref);
  
  return (
    <section ref={ref} className="py-32 px-6 bg-gradient-to-br from-[#0d87f2] to-[#004182] text-white relative overflow-hidden">
      <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCA2MCA2MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZyBmaWxsPSJub25lIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPjxnIGZpbGw9IiNmZmZmZmYiIGZpbGwtb3BhY2l0eT0iMC4wMyI+PGNpcmNsZSBjeD0iMzAiIGN5PSIzMCIgcj0iMiIvPjwvZz48L2c+PC9zdmc+')] opacity-50" />
      <div className="max-w-4xl mx-auto text-center relative z-10">
        <div 
          className="w-24 h-24 rounded-full bg-white/10 flex items-center justify-center mx-auto mb-8 transition-all duration-700"
          style={{
            opacity: isInView ? 1 : 0,
            transform: isInView ? 'scale(1)' : 'scale(0)',
          }}
        >
          <Sparkles className="w-12 h-12 text-white" />
        </div>
        
        <h2 
          className="text-3xl md:text-5xl font-bold mb-6 transition-all duration-700"
          style={{
            opacity: isInView ? 1 : 0,
            transform: isInView ? 'translateY(0)' : 'translateY(20px)',
            transitionDelay: '200ms'
          }}
        >
          Ready to Start Your Growth Engine?
        </h2>
        <p 
          className="text-xl opacity-90 max-w-2xl mx-auto mb-8 transition-all duration-700"
          style={{
            opacity: isInView ? 0.9 : 0,
            transform: isInView ? 'translateY(0)' : 'translateY(20px)',
            transitionDelay: '400ms'
          }}
        >
          Join thousands of professionals who are growing their LinkedIn presence on autopilot. 
          No spam, no risk, just organic growth.
        </p>
        
        <div 
          className="flex flex-col sm:flex-row gap-4 justify-center items-center transition-all duration-700"
          style={{
            opacity: isInView ? 1 : 0,
            transform: isInView ? 'translateY(0)' : 'translateY(20px)',
            transitionDelay: '600ms'
          }}
        >
          <Button size="lg" variant="secondary" asChild className="bg-white hover:bg-gray-100 text-[#0d87f2] [&_svg]:text-[#0d87f2] font-semibold" data-testid="button-cta-start-trial">
            <Link href="/login">
              <Sparkles className="h-4 w-4 mr-2" />
              Start 14-Day Free Trial
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild className="border-white/30 text-white hover:bg-white/10" data-testid="button-cta-view-features">
            <a href="#section-hero">Explain more</a>
          </Button>
        </div>
        
        <p className="text-sm opacity-75 mt-6">No credit card required. Cancel anytime.</p>
      </div>
    </section>
  );
}

function StickyHeader() {
  const [scrolled, setScrolled] = useState(false);
  
  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 100);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);
  
  return (
    <header
      className="fixed top-0 left-0 right-0 z-40 bg-background/80 backdrop-blur-lg border-b transition-transform duration-300"
      style={{ transform: scrolled ? 'translateY(0)' : 'translateY(-100%)' }}
    >
      <div className="max-w-7xl mx-auto px-6 py-3 flex items-center justify-between">
        <div className="flex items-end">
          <img src={warmlike_logo} alt="" className="h-10 w-10 rounded-full" />
          <span className="text-xl font-bold -ml-2 text-[#0a6cc2]">armLike</span>
        </div>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Button asChild size="sm" className="text-white [&_svg]:text-white" data-testid="button-header-get-started">
            <Link href="/login">Get Started</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}

export default function LandingStatic() {
  return (
    <div className="min-h-screen bg-background">
      <ScrollIndicator />
      <StickyHeader />
      
      <div className="fixed top-6 left-6 z-50">
        <div className="flex items-end">
          <img src={warmlike_logo} alt="" className="h-12 w-12 rounded-full" />
          <span className="text-2xl font-bold -ml-2 text-[#0a6cc2]">armLike</span>
        </div>
      </div>
      
      <div className="fixed top-6 right-6 z-50 flex items-center gap-3">
        <ThemeToggle />
        <Button asChild className="text-white [&_svg]:text-white" data-testid="button-fixed-get-started">
          <Link href="/login">Get Started</Link>
        </Button>
      </div>
      <StaticHeroSection />
      <StaticStep1Section />
      <StaticStep2Section />
      <StaticStep3Section />
      <StaticStep4Section />
      <Step5Section />
      <FinalCTA />
      
      <footer className="py-8 border-t text-center">
        <p className="text-sm text-muted-foreground">
          Â© {new Date().getFullYear()} WarmLike. All rights reserved. |{" "}
          <Link href="/how" className="hover:underline">Animated Landing Page</Link>
        </p>
      </footer>
    </div>
  );
}

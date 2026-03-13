import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ThemeToggle } from "@/components/theme-toggle";
import { Link } from "wouter";
import { Loader2, Eye, EyeOff, AlertCircle, CheckCircle2, Sparkles, TrendingUp, Users, Zap } from "lucide-react";
import warmlike_logo from "@assets/warmlike-logo.png";

const loginSchema = z.object({
  identifier: z.string().min(1, "Email or username is required"),
  password: z.string().min(1, "Password is required"),
});

const forgotPasswordSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
});

const registerSchema = z.object({
  username: z.string()
    .min(3, "Username must be at least 3 characters")
    .max(30, "Username must be less than 30 characters")
    .regex(/^[a-zA-Z0-9_]+$/, "Username can only contain letters, numbers, and underscores"),
  email: z.string().email("Please enter a valid email address"),
  password: z.string()
    .min(8, "Password must be at least 8 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one number"),
});

function PasswordStrengthIndicator({ password }: { password: string }) {
  const checks = [
    { label: "At least 8 characters", valid: password.length >= 8 },
    { label: "One uppercase letter", valid: /[A-Z]/.test(password) },
    { label: "One lowercase letter", valid: /[a-z]/.test(password) },
    { label: "One number", valid: /[0-9]/.test(password) },
  ];

  if (!password) return null;

  return (
    <div className="mt-2 space-y-1" role="list" aria-label="Password requirements">
      {checks.map((check, index) => (
        <div
          key={index}
          className={`flex items-center gap-2 text-xs ${check.valid ? "text-green-600 dark:text-green-400" : "text-muted-foreground"
            }`}
          role="listitem"
          aria-label={`${check.label}: ${check.valid ? "met" : "not met"}`}
        >
          {check.valid ? (
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-3 w-3" aria-hidden="true" />
          )}
          <span>{check.label}</span>
        </div>
      ))}
    </div>
  );
}

const features = [
  {
    icon: TrendingUp,
    title: "3x Organic Reach",
    description: "Boost your LinkedIn posts visibility naturally"
  },
  {
    icon: Users,
    title: "500+ Monthly Visitors",
    description: "Drive qualified traffic to your profile"
  },
  {
    icon: Zap,
    title: "Warm Likes in Return",
    description: "Genuine reactions while you focus on content"
  },
  {
    icon: Sparkles,
    title: "AI-Powered Targeting",
    description: "Right audience and right moment"
  }
];

export default function Login() {
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotPasswordSent, setForgotPasswordSent] = useState(false);
  const [randomUsers, setRandomUsers] = useState<string[]>([]);

  useEffect(() => {
    fetch("https://randomuser.me/api/?results=4&inc=picture")
      .then(res => res.json())
      .then(data => {
        const photos = data.results?.map((user: { picture: { medium: string } }) => user.picture.medium) || [];
        setRandomUsers(photos);
      })
      .catch(() => { });
  }, []);

  const loginForm = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      identifier: "",
      password: "",
    },
  });

  const registerForm = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      username: "",
      email: "",
      password: "",
    },
  });

  const forgotPasswordForm = useForm({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: "",
    },
  });

  const watchRegisterPassword = registerForm.watch("password");

  const onLogin = async (data: z.infer<typeof loginSchema>) => {
    setIsLoading(true);
    try {
      const response = await apiRequest("POST", "/api/auth/login", data, { suppress401Redirect: true });
     const userData = await response.json();
       queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });

       window.location.href = "/dashboard";
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Login failed",
        description: error.message,
      });
      loginForm.setFocus("identifier");
    } finally {
      setIsLoading(false);
    }
  };

  const onForgotPassword = async (data: z.infer<typeof forgotPasswordSchema>) => {
    setIsLoading(true);
    try {
      await apiRequest("POST", "/api/auth/forgot-password", data);
      setForgotPasswordSent(true);
      toast({
        title: "Check your email",
        description: "If an account exists with that email, you'll receive a password reset link.",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Request failed",
        description: error.message,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const onRegister = async (data: z.infer<typeof registerSchema>) => {
    setIsLoading(true);
    try {
      const response = await apiRequest("POST", "/api/auth/register", data);
      const userData = await response.json();

      // Track referral if code exists in localStorage
      const referralCode = localStorage.getItem("referralCode");
      if (referralCode && userData?.id) {
        try {
          await apiRequest("POST", "/api/affiliate/track-referral", {
            referralCode,
            userId: userData.id
          });
          localStorage.removeItem("referralCode");
        } catch (e) {
          console.log("Referral tracking failed:", e);
        }
      }

       queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });

       window.location.href = "/dashboard";
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Registration failed",
        description: error.message,
      });
      registerForm.setFocus("username");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground focus:rounded-md"
        data-testid="skip-to-content"
      >
        Skip to main content
      </a>
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="absolute top-4 left-4">
          <ThemeToggle />
        </div>

        <Card
          id="main-content"
          className="w-full max-w-md border-0 shadow-none lg:border lg:shadow-sm"
          role="main"
          aria-labelledby="login-heading"
        >
          <CardHeader className="text-center space-y-2">
            <div className="flex items-center justify-center mb-4">
              <Link
                href="/"
                className="flex items-center cursor-pointer hover:opacity-80 transition-opacity focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 rounded-md"
                data-testid="link-logo-home"
                aria-label="WarmLike - Go to homepage"
              >
                <img
                  src={warmlike_logo}
                  alt=""
                  className="h-10 w-10 rounded-full"
                  aria-hidden="true"
                />
                <span className="text-3xl font-bold -ml-1 text-[#0a6cc2]">armLike</span>
              </Link>
            </div>
            <CardTitle className="text-2xl font-bold" id="login-heading">
              Welcome back
            </CardTitle>
            <CardDescription>
              Sign in to your account or create a new one
            </CardDescription>
          </CardHeader>

          <CardContent>
            <Tabs defaultValue="login" className="w-full">
              <TabsList className="grid w-full grid-cols-2 mb-6" role="tablist">
                <TabsTrigger
                  value="login"
                  data-testid="tab-login"
                  aria-controls="login-panel"
                >
                  Sign In
                </TabsTrigger>
                <TabsTrigger
                  value="register"
                  data-testid="tab-register"
                  aria-controls="register-panel"
                >
                  Create Account
                </TabsTrigger>
              </TabsList>

              <TabsContent
                value="login"
                id="login-panel"
                role="tabpanel"
                aria-labelledby="tab-login"
              >
                {showForgotPassword ? (
                  forgotPasswordSent ? (
                    <div className="text-center space-y-4">
                      <div className="mx-auto w-12 h-12 rounded-full bg-green-100 dark:bg-green-900/20 flex items-center justify-center">
                        <CheckCircle2 className="h-6 w-6 text-green-600 dark:text-green-400" />
                      </div>
                      <h3 className="font-semibold text-lg">Check your email</h3>
                      <p className="text-sm text-muted-foreground">
                        If an account exists with that email, you'll receive a password reset link shortly.
                      </p>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setShowForgotPassword(false);
                          setForgotPasswordSent(false);
                          forgotPasswordForm.reset();
                        }}
                        data-testid="button-back-to-login"
                      >
                        Back to login
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="text-center mb-4">
                        <h3 className="font-semibold text-lg">Forgot your password?</h3>
                        <p className="text-sm text-muted-foreground">
                          Enter your email and we'll send you a reset link.
                        </p>
                      </div>
                      <Form {...forgotPasswordForm}>
                        <form
                          onSubmit={forgotPasswordForm.handleSubmit(onForgotPassword)}
                          className="space-y-4"
                          noValidate
                        >
                          <FormField
                            control={forgotPasswordForm.control}
                            name="email"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel htmlFor="forgot-email">Email</FormLabel>
                                <FormControl>
                                  <Input
                                    {...field}
                                    id="forgot-email"
                                    type="email"
                                    placeholder="Enter your email"
                                    autoComplete="email"
                                    data-testid="input-forgot-email"
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                          <Button
                            type="submit"
                            className="w-full text-white"
                            disabled={isLoading}
                            data-testid="button-send-reset"
                          >
                            {isLoading ? (
                              <>
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                Sending...
                              </>
                            ) : (
                              "Send Reset Link"
                            )}
                          </Button>
                        </form>
                      </Form>
                      <Button
                        variant="ghost"
                        className="w-full"
                        onClick={() => setShowForgotPassword(false)}
                        data-testid="button-cancel-forgot"
                      >
                        Back to login
                      </Button>
                    </div>
                  )
                ) : (
                  <Form {...loginForm}>
                    <form
                      onSubmit={loginForm.handleSubmit(onLogin)}
                      className="space-y-4"
                      noValidate
                      aria-label="Login form"
                    >
                      <FormField
                        control={loginForm.control}
                        name="identifier"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel htmlFor="login-identifier">Email or Username</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                id="login-identifier"
                                placeholder="Enter your email or username"
                                autoComplete="username"
                                autoCapitalize="none"
                                autoCorrect="off"
                                spellCheck="false"
                                aria-describedby="login-identifier-error"
                                data-testid="input-identifier"
                              />
                            </FormControl>
                            <FormMessage id="login-identifier-error" role="alert" />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={loginForm.control}
                        name="password"
                        render={({ field }) => (
                          <FormItem>
                            <div className="flex items-center justify-between">
                              <FormLabel htmlFor="login-password">Password</FormLabel>
                              <button
                                type="button"
                                className="text-xs text-primary hover:underline"
                                onClick={() => setShowForgotPassword(true)}
                                data-testid="link-forgot-password"
                              >
                                Forgot password?
                              </button>
                            </div>
                            <FormControl>
                              <div className="relative">
                                <Input
                                  {...field}
                                  id="login-password"
                                  type={showPassword ? "text" : "password"}
                                  placeholder="Enter your password"
                                  autoComplete="current-password"
                                  aria-describedby="login-password-error"
                                  data-testid="input-password"
                                  className="pr-10"
                                />
                                <button
                                  type="button"
                                  className="absolute right-0 top-0 h-full px-3 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                                  onClick={() => setShowPassword(!showPassword)}
                                  aria-label={showPassword ? "Hide password" : "Show password"}
                                  aria-pressed={showPassword}
                                  data-testid="button-toggle-password"
                                >
                                  {showPassword ? (
                                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                                  ) : (
                                    <Eye className="h-4 w-4" aria-hidden="true" />
                                  )}
                                </button>
                              </div>
                            </FormControl>
                            <FormMessage id="login-password-error" role="alert" />
                          </FormItem>
                        )}
                      />
                      <Button
                        type="submit"
                        className="w-full text-white"
                        disabled={isLoading}
                        data-testid="button-login"
                        aria-busy={isLoading}
                      >
                        {isLoading ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Signing in...</span>
                          </>
                        ) : (
                          "Sign In"
                        )}
                      </Button>
                    </form>
                  </Form>
                )}
              </TabsContent>

              <TabsContent
                value="register"
                id="register-panel"
                role="tabpanel"
                aria-labelledby="tab-register"
              >
                <Form {...registerForm}>
                  <form
                    onSubmit={registerForm.handleSubmit(onRegister)}
                    className="space-y-4"
                    noValidate
                    aria-label="Registration form"
                  >
                    <FormField
                      control={registerForm.control}
                      name="username"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel htmlFor="register-username">Username</FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              id="register-username"
                              placeholder="Choose a username"
                              autoComplete="username"
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck="false"
                              aria-describedby="register-username-hint register-username-error"
                              data-testid="input-register-username"
                            />
                          </FormControl>
                          <p id="register-username-hint" className="text-xs text-muted-foreground">
                            3-30 characters, letters, numbers, and underscores only
                          </p>
                          <FormMessage id="register-username-error" role="alert" />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={registerForm.control}
                      name="email"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel htmlFor="register-email">Email</FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              id="register-email"
                              type="email"
                              placeholder="Enter your email"
                              autoComplete="email"
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck="false"
                              aria-describedby="register-email-error"
                              data-testid="input-register-email"
                            />
                          </FormControl>
                          <FormMessage id="register-email-error" role="alert" />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={registerForm.control}
                      name="password"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel htmlFor="register-password">Password</FormLabel>
                          <FormControl>
                            <div className="relative">
                              <Input
                                {...field}
                                id="register-password"
                                type={showRegisterPassword ? "text" : "password"}
                                placeholder="Create a password"
                                autoComplete="new-password"
                                aria-describedby="register-password-requirements register-password-error"
                                data-testid="input-register-password"
                                className="pr-10"
                              />
                              <button
                                type="button"
                                className="absolute right-0 top-0 h-full px-3 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                                onClick={() => setShowRegisterPassword(!showRegisterPassword)}
                                aria-label={showRegisterPassword ? "Hide password" : "Show password"}
                                aria-pressed={showRegisterPassword}
                                data-testid="button-toggle-register-password"
                              >
                                {showRegisterPassword ? (
                                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <Eye className="h-4 w-4" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          </FormControl>
                          <div id="register-password-requirements">
                            <PasswordStrengthIndicator password={watchRegisterPassword} />
                          </div>
                          <FormMessage id="register-password-error" role="alert" />
                        </FormItem>
                      )}
                    />
                    <Button
                      type="submit"
                      className="w-full text-white"
                      disabled={isLoading}
                      data-testid="button-register"
                      aria-busy={isLoading}
                    >
                      {isLoading ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                          <span>Creating account...</span>
                        </>
                      ) : (
                        "Create Account"
                      )}
                    </Button>
                  </form>
                </Form>
              </TabsContent>
            </Tabs>



            <p className="mt-6 text-center text-sm text-muted-foreground">
              By signing in, you agree to our{" "}
              <Link href="/terms" className="underline hover:text-foreground">
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="underline hover:text-foreground">
                Privacy Policy
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-gradient-to-br from-sky-50 via-blue-50 to-indigo-100 dark:from-slate-800 dark:via-slate-800 dark:to-slate-900">
        <div className="absolute inset-0 bg-[url('data:image/svg+xml,%3Csvg%20width%3D%2260%22%20height%3D%2260%22%20viewBox%3D%220%200%2060%2060%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cg%20fill%3D%22none%22%20fill-rule%3D%22evenodd%22%3E%3Cg%20fill%3D%22%230d87f2%22%20fill-opacity%3D%220.05%22%3E%3Cpath%20d%3D%22M36%2034v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6%2034v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6%204V0H4v4H0v2h4v4h2V6h4V4H6z%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E')] opacity-50" />

        <div className="relative z-10 flex flex-col justify-between p-12 w-full">
          <div>
            <p className="text-lg text-slate-600 dark:text-slate-300 max-w-md">Intelligent and 100% organic LinkedIn boosting</p>
          </div>

          <div className="space-y-6">
            <h2 className="text-2xl font-semibold text-slate-800 dark:text-slate-100">Why choose WarmLike?</h2>
            <div className="grid gap-4">
              {features.map((feature, index) => (
                <div
                  key={index}
                  className="flex items-start gap-4 p-4 rounded-lg bg-white/60 dark:bg-slate-700/40 backdrop-blur-sm border border-slate-200/50 dark:border-slate-600/30"
                >
                  <div className="flex-shrink-0 w-10 h-10 rounded-full bg-[#0d87f2]/10 dark:bg-[#0d87f2]/20 flex items-center justify-center">
                    <feature.icon className="h-5 w-5 text-[#0d87f2]" />
                  </div>
                  <div>
                    <h3 className="font-medium text-slate-800 dark:text-slate-100">{feature.title}</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400">{feature.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="flex -space-x-2">
                {randomUsers.map((photo, i) => (
                  <img
                    key={i}
                    src={photo}
                    alt={`User ${i + 1}`}
                    className="w-8 h-8 rounded-full object-cover border-2 border-white dark:border-slate-700"
                  />
                ))}
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Join <span className="font-semibold text-slate-800 dark:text-slate-100">1,200+</span> founders growing on LinkedIn
              </p>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Trusted by teams at startups and enterprises worldwide
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

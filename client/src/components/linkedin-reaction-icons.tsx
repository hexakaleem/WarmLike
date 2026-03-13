// LinkedIn Reaction Icons Component
import { ThumbsUp, Heart, Sparkles, Lightbulb, HelpCircle, PartyPopper } from "lucide-react";

export const ReactionIcon = ({ type, className = "h-4 w-4" }: { type: string; className?: string }) => {
  const normalizedType = type?.toLowerCase() || 'like';
  
  switch (normalizedType) {
    case 'like':
      return <ThumbsUp className={`${className} text-blue-600`} />;
    case 'celebrate':
      return <PartyPopper className={`${className} text-green-600`} />;
    case 'love':
      return <Heart className={`${className} text-red-500`} />;
    case 'support':
      return <Sparkles className={`${className} text-purple-600`} />;
    case 'insightful':
      return <Lightbulb className={`${className} text-yellow-600`} />;
    case 'curious':
      return <HelpCircle className={`${className} text-pink-500`} />;
    default:
      return <ThumbsUp className={`${className} text-blue-600`} />;
  }
};

export const ReactionOption = ({ type, label }: { type: string; label: string }) => (
  <div className="flex items-center gap-2">
    <ReactionIcon type={type} className="h-4 w-4" />
    <span>{label}</span>
  </div>
);

export const ReactionDisplay = ({ type, className }: { type: string; className?: string }) => (
  <span className={`inline-flex items-center gap-1.5 capitalize ${className || ""}`}>
    {type}
  </span>
);

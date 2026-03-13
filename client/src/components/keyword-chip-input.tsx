import { useState, KeyboardEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface KeywordChipInputProps {
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  className?: string;
  chipVariant?: "default" | "secondary" | "destructive" | "outline";
  maxChips?: number;
  disabled?: boolean;
  testId?: string;
}

export function KeywordChipInput({
  value = [],
  onChange,
  placeholder = "Type and press Enter...",
  className,
  chipVariant = "secondary",
  maxChips = 20,
  disabled = false,
  testId = "keyword-chip",
}: KeywordChipInputProps) {
  const [inputValue, setInputValue] = useState("");

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && inputValue.trim()) {
      e.preventDefault();
      const newKeyword = inputValue.trim().toLowerCase();
      if (!value.includes(newKeyword) && value.length < maxChips) {
        onChange([...value, newKeyword]);
      }
      setInputValue("");
    } else if (e.key === "Backspace" && !inputValue && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  };

  const removeKeyword = (keyword: string) => {
    onChange(value.filter((k) => k !== keyword));
  };

  return (
    <div
      className={cn(
        "flex flex-wrap gap-2 p-2 border rounded-md bg-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
        disabled && "opacity-50 pointer-events-none",
        className
      )}
      data-testid={`container-${testId}`}
    >
      {value.map((keyword) => (
        <Badge
          key={keyword}
          variant={chipVariant}
          className="flex items-center gap-1 h-6 px-2 text-xs"
          data-testid={`chip-keyword-${keyword}`}
        >
          {keyword}
          <button
            type="button"
            onClick={() => removeKeyword(keyword)}
            className="ml-1 rounded-full p-0.5 opacity-70 hover:opacity-100"
            data-testid={`button-remove-${keyword}`}
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      ))}
      <Input
        type="text"
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={value.length === 0 ? placeholder : ""}
        className="flex-1 min-w-[120px] border-0 shadow-none focus-visible:ring-0 p-0 text-sm"
        disabled={disabled || value.length >= maxChips}
        data-testid={`input-${testId}`}
      />
    </div>
  );
}

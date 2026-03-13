import { useState, type KeyboardEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

type TagInputProps = {
  value: string[];
  onChange: (tags: string[]) => void;
  onBlur?: () => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  "data-testid"?: string;
  invalid?: boolean;
};

export function TagInput({ value, onChange, onBlur, placeholder = "Add tags...", disabled = false, className, "data-testid": dataTestId, invalid = false }: TagInputProps) {
  const [pending, setPending] = useState("");

  const addTag = () => {
    const trimmed = pending.trim();
    if (trimmed && !value.includes(trimmed)) {
      onChange([...value, trimmed]);
      setPending("");
    }
  };

  const removeTag = (tagToRemove: string) => {
    onChange(value.filter(tag => tag !== tagToRemove));
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addTag();
    } else if (e.key === "," || e.key === ";") {
      e.preventDefault();
      addTag();
    } else if (e.key === "Backspace" && !pending && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  };

  return (
    <div className={cn("space-y-1 w-full", className)}>
      <div className="flex gap-1 w-full">
        <Input
          value={pending}
          onChange={(e) => setPending(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={onBlur}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={invalid}
          className="flex-1 min-w-0 h-8 text-xs"
          data-testid={dataTestId ? `${dataTestId}-input` : undefined}
        />
        <Button type="button" onClick={addTag} disabled={!pending.trim() || disabled} size="sm" className="h-8 px-2 text-xs shrink-0" data-testid={dataTestId ? `${dataTestId}-add` : undefined}>
          +
        </Button>
      </div>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1" data-testid={dataTestId ? `${dataTestId}-tags` : undefined}>
          {value.map((tag, index) => (
            <Badge key={index} variant="secondary" className="text-[10px] px-1.5 py-0 h-5 gap-0.5" data-testid={dataTestId ? `${dataTestId}-tag-${index}` : undefined}>
              {tag}
              <button
                type="button"
                onClick={() => removeTag(tag)}
                disabled={disabled}
                className="hover:text-destructive"
                data-testid={dataTestId ? `${dataTestId}-remove-${index}` : undefined}
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

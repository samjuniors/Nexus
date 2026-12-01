import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Register the Nexus type scale (globals.css --text-micro / --text-ui) as font sizes;
// otherwise tailwind-merge reads `text-micro` as a colour and drops the real text colour.
const twMerge = extendTailwindMerge({ extend: { theme: { text: ["micro", "ui"] } } })

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

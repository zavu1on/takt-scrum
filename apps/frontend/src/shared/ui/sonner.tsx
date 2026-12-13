import { useSyncExternalStore } from "react"
import { useTheme } from "@/shared/lib/theme"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const WIDE_QUERY = "(min-width: 768px)"

function subscribeWide(onChange: () => void) {
  const media = matchMedia(WIDE_QUERY)
  media.addEventListener("change", onChange)
  return () => media.removeEventListener("change", onChange)
}

const isWide = () => matchMedia(WIDE_QUERY).matches

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme } = useTheme()
  // Toasts sit bottom right from 768px and top center on narrower screens.
  const wide = useSyncExternalStore(subscribeWide, isWide, () => true)

  return (
    <Sonner
      theme={theme}
      position={wide ? "bottom-right" : "top-center"}
      duration={4000}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }

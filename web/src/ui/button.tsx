// Adapted from shadcn/ui's Button, with the kitchen palette and native button semantics.
import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-colors disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-chili text-white hover:bg-[#bd3f23]',
        secondary: 'bg-pine text-white hover:bg-[#225339]',
        ghost: 'text-pine hover:bg-[#edf3e9]',
        outline: 'border border-line bg-white hover:bg-[#f6f8ee]',
      },
      size: {
        default: 'min-h-10 px-4',
        sm: 'min-h-9 px-2 text-[0.8125rem]',
        lg: 'min-h-12 rounded-2xl px-5 text-base shadow-[0_3px_0_#b7351c]',
        icon: 'size-10 shrink-0',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

export function Button({ className, variant, size, ...props }:
  ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return <button type="button" data-slot="button"
    className={twMerge(clsx(buttonVariants({ variant, size }), className))} {...props} />
}

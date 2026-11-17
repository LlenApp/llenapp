import { Skeleton } from '@/components/ui/skeleton'

/** Skeleton shown while the session and company data load. */
export function FullPageLoading() {
  return (
    <div className="flex min-h-svh" aria-busy="true" aria-label="Cargando">
      <div className="hidden w-60 shrink-0 border-r p-4 md:block">
        <Skeleton className="mb-8 h-6 w-32" />
        <div className="space-y-3">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-3/4" />
        </div>
      </div>
      <div className="flex-1 p-4 md:p-8">
        <Skeleton className="mb-6 h-8 w-48" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      </div>
    </div>
  )
}

import { useLocation } from 'react-router-dom'
import { useLanguage } from '../i18n/LanguageContext'

const block = 'animate-pulse rounded bg-gray-200/70'

export const ProductCardSkeleton = () => (
  <div className="overflow-hidden rounded-lg border border-gray-100 bg-white shadow-card">
    <div className="p-3">
      <div className={`${block} aspect-[4/3] w-full rounded-md`} />
    </div>
    <div className="space-y-2 px-3 pb-3">
      <div className={`${block} h-4 w-11/12`} />
      <div className={`${block} h-4 w-2/3`} />
      <div className={`${block} mt-2 h-5 w-1/2`} />
      <div className={`${block} mt-2 h-8 w-full rounded-md`} />
    </div>
  </div>
)

export const ProductGridSkeleton = ({ count = 8, className = '' }) => (
  <div className={`grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 ${className}`} aria-hidden="true">
    {Array.from({ length: count }, (_, index) => (
      <ProductCardSkeleton key={index} />
    ))}
  </div>
)

const ListSkeleton = () => (
  <>
    <div className={`${block} h-4 w-44`} />
    <div className={`${block} mt-3 h-24 w-full rounded-lg sm:h-32`} />
    <div className="mt-4 grid gap-5 lg:grid-cols-[240px_1fr]">
      <div className="hidden lg:block">
        <div className={`${block} h-80 w-full rounded-lg`} />
      </div>
      <div>
        <div className={`${block} h-11 w-full rounded-lg`} />
        <ProductGridSkeleton count={8} className="mt-3" />
      </div>
    </div>
  </>
)

const DetailSkeleton = () => (
  <>
    <div className={`${block} h-4 w-56`} />
    <div className="mt-4 grid gap-6 lg:grid-cols-2">
      <div className={`${block} aspect-square w-full rounded-lg`} />
      <div className="space-y-3">
        <div className={`${block} h-7 w-11/12`} />
        <div className={`${block} h-4 w-1/2`} />
        <div className={`${block} h-16 w-full rounded-lg`} />
        <div className={`${block} h-4 w-full`} />
        <div className={`${block} h-4 w-4/5`} />
        <div className={`${block} mt-4 h-12 w-full rounded-md`} />
      </div>
    </div>
  </>
)

const PageSkeleton = () => {
  const { pathname } = useLocation()
  const { t } = useLanguage()

  const isDetail = /^\/(products|product)\//.test(pathname)
  const isList = /^\/(shop|search|collections|offer-zone)(\/|$)/.test(pathname)

  return (
    <div className="container-gb py-4" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{t('common.loading')}</span>
      {isDetail ? <DetailSkeleton /> : isList ? <ListSkeleton /> : (
        <>
          <div className={`${block} h-7 w-52`} />
          <div className={`${block} mt-3 h-4 w-72 max-w-full`} />
          <ProductGridSkeleton count={4} className="mt-6" />
        </>
      )}
    </div>
  )
}

export default PageSkeleton

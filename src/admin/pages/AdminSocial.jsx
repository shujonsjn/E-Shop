import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Megaphone,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Trash2,
} from 'lucide-react'
import toast from 'react-hot-toast'
import {
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_INPUT_CLASS,
  ADMIN_LABEL_CLASS,
  AdminEmptyState,
  AdminModal,
  AdminPageHeader,
  AdminPanel,
  AdminSectionHeader,
  AdminStatCard,
} from '../../components/admin/AdminUI'
import { useAdminLang } from '../i18n/AdminLanguage'
import { fetchSocialState, socialAction } from '../../services/social'
import {
  DEFAULT_SOCIAL_SETTINGS,
  slotTimesFor,
} from '../../../shared/social-plan.js'

const SMALL_BTN =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 shadow-sm transition hover:border-gray-400 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50'
const SMALL_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-transparent bg-[#EF4A23] px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#d63a16] disabled:cursor-not-allowed disabled:opacity-50'
const SMALL_DANGER =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 shadow-sm transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50'

const COPY = {
  bn: {
    title: 'ফেসবুক পেজ অটো-পোস্টিং',
    subtitle:
      'প্রোডাক্ট, অফার, ক্যাটাগরি, নতুন পণ্য, গিফট আইডিয়া ও দরকারি টিপস থেকে ভিন্ন ভিন্ন পোস্ট তৈরি করে আপনার Facebook পেজে নিজে থেকে schedule করবে।',
    testConnection: 'কানেকশন পরীক্ষা করুন',
    testing: 'পরীক্ষা হচ্ছে...',
    refresh: 'রিফ্রেশ',
    loading: 'লোড হচ্ছে...',
    loadError: 'ডেটা লোড করা যায়নি।',
    retry: 'আবার চেষ্টা করুন',
    connectedTitle: 'Facebook Page কানেক্টেড',
    connectedDesc:
      'টোকেন সার্ভারে নিরাপদে আছে। নিচের কাজগুলো এখন আপনার Facebook পেজে যাবে।',
    pageId: 'Page ID',
    pageName: 'পেজের নাম',
    fans: 'ফলোয়ার',
    testOk: 'কানেকশন ঠিক আছে — পেজের সাথে যোগাযোগ হচ্ছে।',
    testFail: 'কানেকশন পরীক্ষা ব্যর্থ হয়েছে।',
    setupTitle: 'Facebook Page কানেক্ট করতে ৩টি ধাপ',
    setupDesc:
      'একবার সেটআপ করলেই এই প্যানেল ও দৈনিক অটো-পোস্টিং কাজ করবে।',
    setupStep1Title: 'Meta App তৈরি করুন',
    setupStep1:
      'developers.facebook.com/apps-এ গিয়ে Business টাইপের একটি App খুলুন এবং আপনার Business Portfolio-র সাথে যুক্ত করুন।',
    setupStep2Title: 'System User টোকেন নিন',
    setupStep2:
      'Business Settings → Users → System Users থেকে একটি System User তৈরি করে আপনার Page-এ Full control দিন। Generate Token-এ App ও pages_show_list, pages_read_engagement, pages_manage_posts permission দিন। এই টোকেন কপি করুন — সার্ভার নিজেই এটি থেকে Page Access Token নিয়ে পোস্ট করবে।',
    setupStep3Title: 'Vercel-এ যোগ করুন',
    setupStep3:
      'Vercel → Project → Settings → Environment Variables-এ META_PAGE_ID ও META_PAGE_ACCESS_TOKEN যোগ করুন, তারপর Redeploy করুন। Page ID পাবেন Page → About → Page transparency থেকে, অথবা Page token দিয়ে GET /me?fields=id,name চালিয়ে।',
    setupEnvNote:
      'META_PAGE_ID = আপনার পেজের নিউমেরিক আইডি • META_PAGE_ACCESS_TOKEN = System User টোকেন বা সরাসরি Page Access Token (গোপন রাখুন)',
    setupSecretNote:
      'টোকেন কখনো চ্যাট, স্ক্রিনশট বা কোডে শেয়ার করবেন না — শুধু Vercel Environment Variables-এ রাখুন। System User Token সাধারণত দীর্ঘদিন থাকে; Graph API Explorer-এর টোকেন ১–২ ঘণ্টায় শেষ হয়ে যায়।',
    openMetaApps: 'Meta Apps খুলুন',
    openSystemUsers: 'System Users খুলুন',
    openVercel: 'Vercel Dashboard খুলুন',
    settingsTitle: 'পোস্ট সেটিংস',
    settingsDesc:
      'কত দিনের পোস্ট আগে থেকে তৈরি থাকবে এবং দৈনিক অটো-পোস্টিং চালু থাকবে কিনা ঠিক করুন।',
    autoFillTitle: 'প্রতিদিন নিজে থেকে পোস্ট করুন',
    autoFillDesc:
      'চালু থাকলে প্রতিদিন সকাল ৬টার দিকে (ঢাকা সময়) নতুন পোস্ট তৈরি করে Facebook-এ schedule করবে। বন্ধ থাকলে আপনি নিজে তৈরি করে schedule করবেন।',
    daysLabel: 'কত দিনের পোস্ট আগে থেকে তৈরি থাকবে',
    daysSuffix: 'দিন',
    perDayLabel: 'দিনে কতটি পোস্ট',
    perDaySuffix: 'টি',
    slotsNote: 'ঢাকা সময় অনুযায়ী পোস্টের সময়',
    saveSettings: 'সেটিংস সেভ করুন',
    saving: 'সেভ হচ্ছে...',
    generate: 'নতুন পোস্ট তৈরি করুন',
    generating: 'তৈরি হচ্ছে...',
    settingsSaved: 'সেটিংস সেভ হয়েছে।',
    generatedSome:
      'নতুন পোস্ট তৈরি হয়েছে। এখন "Facebook-এ schedule করুন" চাপুন।',
    generatedZero: 'নতুন পোস্ট তৈরি হয়নি — এই সময়ের সব স্লট ভরা আছে।',
    actionError: 'কাজটি সম্পন্ন করা যায়নি।',
    connectFirst: 'আগে Facebook Page কানেক্ট করুন।',
    lastRun: 'শেষ অটো-রান',
    neverRun:
      'এখনও অটো-রান হয়নি। প্রতিদিন সকাল ৬টার দিকে এটি নিজে থেকে চলবে।',
    cronNote: 'দৈনিক অটো-রান ঢাকা সময় সকাল ৬টার দিকে (Vercel Cron) চলে।',
    modeAuto: 'অটো',
    modeReconcile: 'শুধু স্টেটাস আপডেট',
    runErrors: 'শেষ ভুল',
    statScheduled: 'আসন্ন পোস্ট',
    statOnFb: 'Facebook-এ schedule',
    statPending: 'এখনও বাকি',
    statPosted: 'পোস্ট হয়েছে',
    statFailed: 'ব্যর্থ',
    syncAll: 'Facebook-এ schedule করুন',
    syncing: 'schedule হচ্ছে...',
    pendingSuffix: 'টি পোস্ট এখনও Facebook-এ schedule হয়নি।',
    tabScheduled: 'আসন্ন',
    tabPosted: 'পোস্ট হয়েছে',
    tabFailed: 'ব্যর্থ',
    queueTitle: 'পোস্টের তালিকা',
    queueDesc:
      'প্রতিটি পোস্ট পাঠানোর আগে এডিট বা মুছে ফেলতে পারবেন। Facebook-এ schedule হয়ে গেলে সেই সময়েই নিজে থেকে পোস্ট হবে।',
    emptyScheduledTitle: 'কোনো আসন্ন পোস্ট নেই',
    emptyScheduledDesc:
      'নতুন পোস্ট তৈরি করুন, তারপর Facebook-এ schedule করুন।',
    emptyPostedTitle: 'এখনও কোনো পোস্ট হয়নি',
    emptyPostedDesc: 'পোস্ট হওয়ার পর এখানে তার ইতিহাস দেখা যাবে।',
    emptyFailedTitle: 'কোনো ব্যর্থ পোস্ট নেই',
    emptyFailedDesc: 'কোনো পোস্ট ব্যর্থ হলে এখানে কারণসহ দেখা যাবে।',
    statusOnFb: 'Facebook-এ schedule হয়েছে',
    statusNotOnFb: 'Facebook-এ যায়নি',
    statusPosted: 'পোস্ট হয়েছে',
    statusFailed: 'ব্যর্থ',
    kindOffer: 'অফার',
    kindProduct: 'প্রোডাক্ট',
    kindCategory: 'ক্যাটাগরি',
    kindNew: 'নতুন পণ্য',
    kindGift: 'গিফট আইডিয়া',
    kindTrust: 'টিপস',
    kindGuide: 'গাইড',
    kindEngage: 'প্রশ্ন',
    edit: 'এডিট',
    postNow: 'এখনই পোস্ট করুন',
    delete: 'মুছুন',
    removeHistory: 'তালিকা থেকে মুছুন',
    viewFb: 'Facebook-এ দেখুন',
    attempts: 'চেষ্টা',
    confirmPostNow: 'এখনই Facebook পেজে পোস্ট করা হবে। নিশ্চিত?',
    confirmPostNowScheduled:
      'এখনই Facebook পেজে পোস্ট করা হবে এবং আগের schedule বাতিল হয়ে যাবে। নিশ্চিত?',
    confirmDelete: 'পোস্টটি মুছে ফেলবেন?',
    confirmDeleteScheduled:
      'এই পোস্টটি Facebook-এর schedule থেকেও মুছে যাবে। নিশ্চিত?',
    selectAll: 'সব সিলেক্ট করুন',
    deleteSelected: 'সিলেক্টেড মুছুন',
    confirmDeleteSelected: 'নির্বাচিত পোস্টগুলো মুছে ফেলা হবে। নিশ্চিত?',
    confirmDeleteSelectedOnFb:
      'নির্বাচিত পোস্টগুলো Facebook-এর schedule থেকেও মুছে ফেলা হবে। নিশ্চিত?',
    postsDeleted: 'নির্বাচিত পোস্টগুলো মুছে ফেলা হয়েছে।',
    confirmRemoveHistory:
      'শুধু এই তালিকা থেকে মুছে যাবে; Facebook পেজের পোস্ট থাকবে। নিশ্চিত?',
    postNowSuccess: 'Facebook পেজে পোস্ট হয়েছে।',
    postNowFail: 'পোস্ট করা যায়নি।',
    postDeleted: 'পোস্ট মুছে ফেলা হয়েছে।',
    postUpdated: 'পোস্ট আপডেট ও Facebook-এ আবার schedule হয়েছে।',
    postUpdatedLocal:
      'পোস্ট আপডেট হয়েছে (এখনও Facebook-এ schedule হয়নি)।',
    updatedButNotScheduled:
      'পোস্ট সেভ হয়েছে, কিন্তু Facebook-এ schedule করা যায়নি',
    editTitle: 'পোস্ট এডিট করুন',
    editSubtitle: 'ক্যাপশন, ছবি ও কখন পোস্ট হবে তা পরিবর্তন করুন।',
    captionLabel: 'ক্যাপশন',
    imageLabel: 'ছবির URL (প্রতি লাইনে একটি, সর্বোচ্চ ১০টি)',
    imageHint: 'একাধিক ছবি দিলে Facebook-এ সবগুলো একসাথে একটি পোস্টে যাবে।',
    photosCount: 'ছবি',
    timeLabel: 'কখন পোস্ট হবে',
    timeHint:
      'কমপক্ষে ১৫ মিনিট পরে এবং সর্বোচ্চ ৩০ দিনের মধ্যে সময় দিন। এখনই পোস্ট করতে বাইরে "এখনই পোস্ট করুন" ব্যবহার করুন।',
    rescheduleHint:
      'সেভ করলে Facebook-এর পুরোনো schedule বাতিল হয়ে নতুন সময়ে আবার schedule হবে।',
    captionRequired: 'ক্যাপশন খালি রাখা যাবে না।',
    timeRequired: 'সঠিক সময় দিন।',
    timeMin: 'কমপক্ষে ১৫ মিনিট পরের সময় দিন।',
    timeMax: 'সর্বোচ্চ ৩০ দিনের মধ্যে সময় দিন।',
    cancel: 'বাতিল',
    save: 'সেভ করুন',
    savingEdit: 'সেভ হচ্ছে...',
    preview: 'প্রিভিউ',
    syncSuccessAll: 'সব পোস্ট Facebook-এ schedule হয়েছে।',
    syncNothing: 'Facebook-এ schedule করার মতো কোনো পোস্ট নেই।',
    syncSomeFailed: 'কিছু পোস্ট schedule করা যায়নি',
  },
  en: {
    title: 'Facebook Page Auto-Posting',
    subtitle:
      'Builds a varied mix of product, offer, category, new arrival, gift idea and tip posts, then schedules them to your Facebook Page automatically.',
    testConnection: 'Test connection',
    testing: 'Testing...',
    refresh: 'Refresh',
    loading: 'Loading...',
    loadError: 'Could not load data.',
    retry: 'Try again',
    connectedTitle: 'Facebook Page connected',
    connectedDesc:
      'The token is stored safely on the server. Actions below will now go to your Facebook Page.',
    pageId: 'Page ID',
    pageName: 'Page name',
    fans: 'Followers',
    testOk: 'Connection is working — the Page responded.',
    testFail: 'Connection test failed.',
    setupTitle: 'Connect your Facebook Page in 3 steps',
    setupDesc:
      'Set this up once and this panel plus daily auto-posting will work.',
    setupStep1Title: 'Create a Meta App',
    setupStep1:
      'Open developers.facebook.com/apps, create a Business type App and connect it to your Business Portfolio.',
    setupStep2Title: 'Get a System User Token',
    setupStep2:
      'In Business Settings → Users → System Users, create a System User and give it Full control of your Page. In Generate Token select the App and permissions pages_show_list, pages_read_engagement, pages_manage_posts. Copy that token — the server automatically exchanges it for a Page access token before posting.',
    setupStep3Title: 'Add them in Vercel',
    setupStep3:
      'In Vercel → Project → Settings → Environment Variables add META_PAGE_ID and META_PAGE_ACCESS_TOKEN, then Redeploy. Find the Page ID under Page → About → Page transparency, or call GET /me?fields=id,name with the Page token.',
    setupEnvNote:
      'META_PAGE_ID = numeric Page ID • META_PAGE_ACCESS_TOKEN = System User token or a Page access token directly (keep secret)',
    setupSecretNote:
      'Never share the token in chat, screenshots or code — keep it only in Vercel Environment Variables. System User tokens are long-lived; tokens from Graph API Explorer expire in 1–2 hours.',
    openMetaApps: 'Open Meta Apps',
    openSystemUsers: 'Open System Users',
    openVercel: 'Open Vercel Dashboard',
    settingsTitle: 'Post settings',
    settingsDesc:
      'Choose how many days of posts stay queued and whether daily auto-posting is enabled.',
    autoFillTitle: 'Post automatically every day',
    autoFillDesc:
      'When enabled, a daily job around 6 AM Dhaka time creates new posts and schedules them on Facebook. When disabled, you generate and schedule posts yourself.',
    daysLabel: 'Days of posts to keep queued',
    daysSuffix: 'days',
    perDayLabel: 'Posts per day',
    perDaySuffix: 'posts',
    slotsNote: 'Posting times in Dhaka time',
    saveSettings: 'Save settings',
    saving: 'Saving...',
    generate: 'Generate new posts',
    generating: 'Generating...',
    settingsSaved: 'Settings saved.',
    generatedSome:
      'New posts are ready. Now press "Schedule on Facebook".',
    generatedZero: 'No new posts were created — all slots are already filled.',
    actionError: 'The action could not be completed.',
    connectFirst: 'Connect the Facebook Page first.',
    lastRun: 'Last auto-run',
    neverRun:
      'No auto-run yet. It will run daily around 6 AM Dhaka time.',
    cronNote: 'Daily auto-run happens around 6 AM Dhaka time via Vercel Cron.',
    modeAuto: 'Auto',
    modeReconcile: 'Status update only',
    runErrors: 'Last errors',
    statScheduled: 'Upcoming posts',
    statOnFb: 'Scheduled on Facebook',
    statPending: 'Still pending',
    statPosted: 'Published',
    statFailed: 'Failed',
    syncAll: 'Schedule on Facebook',
    syncing: 'Scheduling...',
    pendingSuffix: 'post(s) are not scheduled on Facebook yet.',
    tabScheduled: 'Upcoming',
    tabPosted: 'Published',
    tabFailed: 'Failed',
    queueTitle: 'Post queue',
    queueDesc:
      'You can edit or remove any post before it goes out. Once scheduled on Facebook, it publishes automatically at its scheduled time.',
    emptyScheduledTitle: 'No upcoming posts',
    emptyScheduledDesc: 'Generate new posts, then schedule them on Facebook.',
    emptyPostedTitle: 'Nothing published yet',
    emptyPostedDesc: 'Published posts will appear here as history.',
    emptyFailedTitle: 'No failed posts',
    emptyFailedDesc: 'Failed posts and their reasons will appear here.',
    statusOnFb: 'Scheduled on Facebook',
    statusNotOnFb: 'Not on Facebook yet',
    statusPosted: 'Published',
    statusFailed: 'Failed',
    kindOffer: 'Offer',
    kindProduct: 'Product',
    kindCategory: 'Category',
    kindNew: 'New arrival',
    kindGift: 'Gift idea',
    kindTrust: 'Tips',
    kindGuide: 'Guide',
    kindEngage: 'Engagement',
    edit: 'Edit',
    postNow: 'Post now',
    delete: 'Delete',
    removeHistory: 'Remove from list',
    viewFb: 'View on Facebook',
    attempts: 'attempts',
    confirmPostNow: 'This will post to the Facebook Page right now. Continue?',
    confirmPostNowScheduled:
      'This will post immediately and cancel the existing Facebook schedule. Continue?',
    confirmDelete: 'Delete this post?',
    confirmDeleteScheduled:
      'This will also remove the scheduled post from Facebook. Continue?',
    selectAll: 'Select all',
    deleteSelected: 'Delete selected',
    confirmDeleteSelected: 'The selected posts will be deleted. Continue?',
    confirmDeleteSelectedOnFb:
      'The selected posts will also be removed from the Facebook schedule. Continue?',
    postsDeleted: 'Selected posts deleted.',
    confirmRemoveHistory:
      'This only removes it from this list; the Facebook post will stay. Continue?',
    postNowSuccess: 'Published on the Facebook Page.',
    postNowFail: 'Could not publish the post.',
    postDeleted: 'Post removed.',
    postUpdated: 'Post updated and scheduled on Facebook again.',
    postUpdatedLocal: 'Post updated (not scheduled on Facebook yet).',
    updatedButNotScheduled: 'Post saved, but could not be scheduled on Facebook',
    editTitle: 'Edit post',
    editSubtitle: 'Change the caption, images and scheduled time.',
    captionLabel: 'Caption',
    imageLabel: 'Image URLs (one per line, up to 10)',
    imageHint: 'With multiple images, Facebook publishes them together as one post.',
    photosCount: 'images',
    timeLabel: 'Scheduled time',
    timeHint:
      'Pick a time at least 15 minutes and at most 30 days from now. Use "Post now" outside to publish immediately.',
    rescheduleHint:
      'Saving removes the old Facebook schedule and schedules the updated post at the new time.',
    captionRequired: 'Caption cannot be empty.',
    timeRequired: 'Choose a valid time.',
    timeMin: 'Choose a time at least 15 minutes from now.',
    timeMax: 'Choose a time within 30 days.',
    cancel: 'Cancel',
    save: 'Save',
    savingEdit: 'Saving...',
    preview: 'Preview',
    syncSuccessAll: 'All posts are scheduled on Facebook.',
    syncNothing: 'There are no posts to schedule on Facebook.',
    syncSomeFailed: 'Some posts could not be scheduled',
  },
}

const pad = (value) => String(value).padStart(2, '0')

const toInputValue = (iso) => {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const fromInputValue = (value) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

const formatNumber = (value, isEn) => {
  const number = Number(value) || 0
  try {
    return number.toLocaleString(isEn ? 'en-US' : 'bn-BD')
  } catch {
    return String(number)
  }
}

const formatDateTime = (iso, isEn) => {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  try {
    return new Intl.DateTimeFormat(isEn ? 'en-GB' : 'bn-BD', {
      timeZone: 'Asia/Dhaka',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date)
  } catch {
    return date.toLocaleString()
  }
}

const SetupGuide = ({ text }) => (
  <AdminPanel padded className="border-blue-200 bg-blue-50/40">
    <AdminSectionHeader
      title={text.setupTitle}
      description={text.setupDesc}
    />
    <ol className="mt-4 space-y-3.5">
      {[
        [text.setupStep1Title, text.setupStep1],
        [text.setupStep2Title, text.setupStep2],
        [text.setupStep3Title, text.setupStep3],
      ].map(([stepTitle, stepText], index) => (
        <li key={stepTitle} className="flex items-start gap-3">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EF4A23] text-xs font-bold text-white">
            {index + 1}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900">{stepTitle}</p>
            <p className="mt-0.5 text-sm leading-relaxed text-gray-600">
              {stepText}
            </p>
          </div>
        </li>
      ))}
    </ol>
    <div className="mt-4 rounded-lg border border-blue-200 bg-white p-3.5">
      <p
        className="font-mono text-[11px] leading-relaxed text-gray-700 sm:text-xs"
        data-no-i18n
      >
        {text.setupEnvNote}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <a
          href="https://developers.facebook.com/apps"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          {text.openMetaApps} <ExternalLink size={12} />
        </a>
        <a
          href="https://business.facebook.com/settings/system-users"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          {text.openSystemUsers} <ExternalLink size={12} />
        </a>
        <a
          href="https://vercel.com/dashboard"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          {text.openVercel} <ExternalLink size={12} />
        </a>
      </div>
    </div>
    <p className="mt-3 text-xs leading-relaxed text-amber-800">
      {text.setupSecretNote}
    </p>
  </AdminPanel>
)

const PostCard = ({
  post,
  text,
  isEn,
  configured,
  busy,
  onEdit,
  onPostNow,
  onDelete,
  selectable = false,
  selected = false,
  onToggleSelect,
}) => {
  const isPosted = post.status === 'posted'
  const isFailed = post.status === 'failed'
  const isScheduled = post.status === 'scheduled'
  const onFb = Boolean(post.fbPostId)

  const statusLabel = isPosted
    ? text.statusPosted
    : isFailed
      ? text.statusFailed
      : onFb
        ? text.statusOnFb
        : text.statusNotOnFb
  const statusClass = isPosted
    ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
    : isFailed
      ? 'bg-red-50 text-red-700 ring-red-200'
      : onFb
        ? 'bg-blue-50 text-blue-700 ring-blue-200'
        : 'bg-amber-50 text-amber-800 ring-amber-200'

  const kindLabel =
    {
      offer: text.kindOffer,
      product: text.kindProduct,
      category: text.kindCategory,
      new: text.kindNew,
      gift: text.kindGift,
      trust: text.kindTrust,
      guide: text.kindGuide,
      engage: text.kindEngage,
    }[post.kind] || post.kind

  const when = isPosted
    ? post.postedAt || post.scheduledAt
    : post.scheduledAt
  const posting = busy === `post-${post.id}`
  const postImages =
    Array.isArray(post.imageUrls) && post.imageUrls.length
      ? post.imageUrls
      : post.imageUrl
        ? [post.imageUrl]
        : []

  return (
    <article className="rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row">
        {selectable ? (
          <label className="flex shrink-0 cursor-pointer items-start pt-1">
            <input
              type="checkbox"
              checked={selected}
              onChange={() => onToggleSelect?.(post.id)}
              disabled={Boolean(busy)}
              aria-label={post.productName || post.id}
              className="h-4 w-4 rounded border-gray-300 accent-[#EF4A23]"
            />
          </label>
        ) : null}
        <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
          {postImages[0] ? (
            <img
              src={postImages[0]}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover"
              data-no-i18n
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-gray-300">
              <ImageIcon size={24} />
            </div>
          )}
          {postImages.length > 1 ? (
            <span
              className="absolute bottom-1 right-1 inline-flex items-center gap-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white"
              title={`${formatNumber(postImages.length, isEn)} ${text.photosCount}`}
              data-no-i18n
            >
              <ImageIcon size={10} />
              {formatNumber(postImages.length, isEn)}
            </span>
          ) : null}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${statusClass}`}
              data-no-i18n
            >
              {isPosted ? (
                <CheckCircle2 size={12} />
              ) : isFailed ? (
                <AlertTriangle size={12} />
              ) : (
                <Clock size={12} />
              )}
              {statusLabel}
            </span>
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">
              {kindLabel}
            </span>
            <span
              className="inline-flex items-center gap-1 text-[11px] text-gray-500"
              data-no-i18n
            >
              <CalendarClock size={12} />
              {formatDateTime(when, isEn)}
            </span>
          </div>

          {post.productName ? (
            <p
              className="mt-1.5 truncate text-sm font-semibold text-gray-900"
              data-no-i18n
            >
              {post.productName}
            </p>
          ) : null}

          <p
            className="mt-1 line-clamp-3 whitespace-pre-line text-xs leading-relaxed text-gray-600"
            data-no-i18n
          >
            {post.caption}
          </p>

          {post.error && !isPosted ? (
            <p
              className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-red-600"
              data-no-i18n
            >
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              <span>
                {post.error}
                {post.attempts > 0
                  ? ` (${formatNumber(post.attempts, isEn)} ${text.attempts})`
                  : ''}
              </span>
            </p>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {!isPosted ? (
              <>
                <button
                  type="button"
                  onClick={() => onEdit(post)}
                  disabled={Boolean(busy)}
                  className={SMALL_BTN}
                >
                  <Pencil size={13} /> {text.edit}
                </button>
                <button
                  type="button"
                  onClick={() => onPostNow(post)}
                  disabled={Boolean(busy) || !configured}
                  title={!configured ? text.connectFirst : undefined}
                  className={SMALL_PRIMARY}
                >
                  {posting ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Send size={13} />
                  )}
                  {text.postNow}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(post)}
                  disabled={Boolean(busy) || (isScheduled && onFb && !configured)}
                  title={
                    isScheduled && onFb && !configured
                      ? text.connectFirst
                      : undefined
                  }
                  className={SMALL_DANGER}
                >
                  <Trash2 size={13} /> {text.delete}
                </button>
              </>
            ) : (
              <>
                {onFb ? (
                  <a
                    href={`https://www.facebook.com/${post.fbPostId}`}
                    target="_blank"
                    rel="noreferrer"
                    className={SMALL_BTN}
                  >
                    <ExternalLink size={13} /> {text.viewFb}
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={() => onDelete(post)}
                  disabled={Boolean(busy)}
                  className={SMALL_DANGER}
                >
                  <Trash2 size={13} /> {text.removeHistory}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}

const AdminSocial = () => {
  const { lang } = useAdminLang()
  const isEn = lang === 'en'
  const text = COPY[isEn ? 'en' : 'bn']

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [tab, setTab] = useState('scheduled')
  const [draft, setDraft] = useState({ ...DEFAULT_SOCIAL_SETTINGS })
  const [selectedIds, setSelectedIds] = useState([])
  const [editing, setEditing] = useState(null)
  const [editForm, setEditForm] = useState({
    caption: '',
    imageUrls: '',
    scheduledAt: '',
  })
  const [pageInfo, setPageInfo] = useState(null)
  const [connectionError, setConnectionError] = useState('')

  const applyResponse = (res) => {
    setData((prev) => ({
      ...(prev || {}),
      configured: res.configured,
      pageId: res.pageId,
      settings: res.settings,
      posts: res.posts,
      stats: res.stats,
      lastRun: res.lastRun,
    }))
  }

  const load = async (showSpinner = true) => {
    if (showSpinner) setLoading(true)
    try {
      const res = await fetchSocialState()
      applyResponse(res)
      setDraft({
        ...DEFAULT_SOCIAL_SETTINGS,
        ...(res.settings || {}),
      })
    } catch (error) {
      if (showSpinner) {
        toast.error(error?.message || text.loadError)
      }
    } finally {
      if (showSpinner) setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const posts = data?.posts || []
  const stats = data?.stats || {
    scheduled: 0,
    scheduledOnFb: 0,
    pending: 0,
    posted: 0,
    failed: 0,
  }
  const settingsDirty = Boolean(
    data &&
      (Boolean(draft.autoFill) !== Boolean(data.settings?.autoFill) ||
        Number(draft.days) !== Number(data.settings?.days) ||
        Number(draft.postsPerDay) !== Number(data.settings?.postsPerDay))
  )

  const visiblePosts = useMemo(() => {
    const list = posts.filter((post) => post.status === tab)
    if (tab === 'scheduled') {
      return list.sort(
        (a, b) =>
          new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
      )
    }
    return list.sort((a, b) => {
      const aTime =
        new Date(a.postedAt || a.lastAttemptAt || a.scheduledAt || 0).getTime() ||
        0
      const bTime =
        new Date(b.postedAt || b.lastAttemptAt || b.scheduledAt || 0).getTime() ||
        0
      return bTime - aTime
    })
  }, [posts, tab])

  const scheduledPosts = useMemo(
    () => posts.filter((post) => post.status === 'scheduled'),
    [posts]
  )
  const selectedScheduledIds = useMemo(() => {
    const scheduledIds = new Set(scheduledPosts.map((post) => post.id))
    return selectedIds.filter((id) => scheduledIds.has(id))
  }, [selectedIds, scheduledPosts])
  const allScheduledSelected =
    scheduledPosts.length > 0 &&
    selectedScheduledIds.length === scheduledPosts.length

  const toggleSelectPost = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const toggleSelectAll = () => {
    setSelectedIds(
      allScheduledSelected ? [] : scheduledPosts.map((post) => post.id)
    )
  }

  const handleTest = async () => {
    setBusy('test')
    setConnectionError('')
    try {
      const res = await socialAction('test-connection')
      setPageInfo(res.page || null)
      toast.success(text.testOk)
    } catch (error) {
      setPageInfo(null)
      setConnectionError(error?.message || text.testFail)
      toast.error(error?.message || text.testFail)
    } finally {
      setBusy('')
    }
  }

  const handleSaveSettings = async () => {
    setBusy('settings')
    try {
      const res = await socialAction('save-settings', { settings: draft })
      applyResponse(res)
      setDraft({ ...DEFAULT_SOCIAL_SETTINGS, ...(res.settings || {}) })
      toast.success(text.settingsSaved)
    } catch (error) {
      toast.error(error?.message || text.actionError)
    } finally {
      setBusy('')
    }
  }

  const handleGenerate = async () => {
    setBusy('generate')
    try {
      const res = await socialAction('generate', { ...draft })
      applyResponse(res)
      setDraft({ ...DEFAULT_SOCIAL_SETTINGS, ...(res.settings || {}) })
      const generated = Number(res.result?.generated) || 0
      setTab('scheduled')
      if (generated > 0) {
        toast.success(
          isEn
            ? `${generated} new post(s) created.`
            : `${formatNumber(generated, false)}টি নতুন পোস্ট তৈরি হয়েছে। এখন "Facebook-এ schedule করুন" চাপুন।`
        )
      } else {
        toast(text.generatedZero, { icon: 'ℹ️' })
      }
    } catch (error) {
      toast.error(error?.message || text.actionError)
    } finally {
      setBusy('')
    }
  }

  const handleSyncAll = async () => {
    if (!data?.configured) {
      toast.error(text.connectFirst)
      return
    }
    setBusy('sync')
    let synced = 0
    let failed = 0
    let firstError = ''
    let guard = 0
    try {
      let pending = 1
      while (pending > 0 && guard < 20) {
        const res = await socialAction('sync-schedule', { limit: 3 })
        applyResponse(res)
        const result = res.result || {}
        synced += Number(result.synced) || 0
        failed += Number(result.failed) || 0
        pending = Number(result.pending) || 0
        if (
          !firstError &&
          Array.isArray(result.errors) &&
          result.errors.length > 0
        ) {
          firstError = result.errors[0]?.message || ''
        }
        if (Number(result.failed) > 0 || Number(result.synced) === 0) break
        guard += 1
      }
      if (failed > 0 || firstError) {
        toast.error(
          isEn
            ? `Scheduled ${synced}, failed ${failed}${
                firstError ? `: ${firstError}` : ''
              }`
            : `${formatNumber(synced, false)}টি schedule হয়েছে, ${formatNumber(
                failed,
                false
              )}টি ব্যর্থ${firstError ? `: ${firstError}` : ''}`,
          { duration: 8000 }
        )
      } else if (synced > 0) {
        toast.success(text.syncSuccessAll)
      } else {
        toast(text.syncNothing, { icon: 'ℹ️' })
      }
    } catch (error) {
      toast.error(error?.message || text.actionError)
    } finally {
      setBusy('')
    }
  }

  const openEdit = (post) => {
    const images =
      Array.isArray(post.imageUrls) && post.imageUrls.length
        ? post.imageUrls
        : post.imageUrl
          ? [post.imageUrl]
          : []
    setEditing(post)
    setEditForm({
      caption: post.caption || '',
      imageUrls: images.join('\n'),
      scheduledAt: toInputValue(post.scheduledAt),
    })
  }

  const handleEditSave = async () => {
    if (!editing) return
    if (!editForm.caption.trim()) {
      toast.error(text.captionRequired)
      return
    }
    const iso = fromInputValue(editForm.scheduledAt)
    const when = new Date(iso).getTime()
    if (!iso || !Number.isFinite(when)) {
      toast.error(text.timeRequired)
      return
    }
    if (when < Date.now() + 15 * 60 * 1000) {
      toast.error(text.timeMin)
      return
    }
    if (when > Date.now() + 30 * 24 * 60 * 60 * 1000) {
      toast.error(text.timeMax)
      return
    }
    const imageUrls = [
      ...new Set(
        editForm.imageUrls
          .split(/[\r\n,]+/)
          .map((value) => value.trim())
          .filter(Boolean)
      ),
    ]
    setBusy('edit')
    try {
      const res = await socialAction('update-post', {
        id: editing.id,
        caption: editForm.caption.trim(),
        imageUrl: imageUrls[0] || '',
        imageUrls,
        scheduledAt: iso,
      })
      applyResponse(res)
      setEditing(null)
      if (res.result?.ok === false) {
        toast.error(
          `${text.updatedButNotScheduled}: ${res.result.message || text.actionError}`,
          { duration: 8000 }
        )
      } else if (res.result?.scheduledOnFb) {
        toast.success(text.postUpdated)
      } else {
        toast.success(text.postUpdatedLocal)
      }
    } catch (error) {
      toast.error(error?.message || text.actionError)
    } finally {
      setBusy('')
    }
  }

  const handlePostNow = async (post) => {
    const confirmText = post.fbPostId
      ? text.confirmPostNowScheduled
      : text.confirmPostNow
    if (!window.confirm(confirmText)) return
    setBusy(`post-${post.id}`)
    try {
      const res = await socialAction('post-now', { id: post.id })
      applyResponse(res)
      if (res.result?.posted) {
        toast.success(text.postNowSuccess)
        setTab('posted')
      } else {
        toast.error(res.result?.message || text.postNowFail, { duration: 8000 })
      }
    } catch (error) {
      toast.error(error?.message || text.postNowFail)
    } finally {
      setBusy('')
    }
  }

  const handleDelete = async (post) => {
    const confirmText =
      post.status === 'posted'
        ? text.confirmRemoveHistory
        : post.fbPostId
          ? text.confirmDeleteScheduled
          : text.confirmDelete
    if (!window.confirm(confirmText)) return
    setBusy(`delete-${post.id}`)
    try {
      const res = await socialAction('delete-post', { id: post.id })
      applyResponse(res)
      setSelectedIds((prev) => prev.filter((item) => item !== post.id))
      toast.success(text.postDeleted)
    } catch (error) {
      toast.error(error?.message || text.actionError, { duration: 8000 })
    } finally {
      setBusy('')
    }
  }

  const handleDeleteSelected = async () => {
    const ids = selectedScheduledIds
    if (!ids.length) return
    const idSet = new Set(ids)
    const hasOnFb = scheduledPosts.some(
      (post) => idSet.has(post.id) && post.fbPostId
    )
    const confirmText = hasOnFb
      ? text.confirmDeleteSelectedOnFb
      : text.confirmDeleteSelected
    if (
      !window.confirm(`${confirmText} (${formatNumber(ids.length, isEn)})`)
    ) {
      return
    }
    setBusy('delete-selected')
    try {
      const res = await socialAction('delete-posts', { ids })
      applyResponse(res)
      setSelectedIds([])
      const result = res.result || {}
      const failed = Array.isArray(result.failed) ? result.failed : []
      const deleted = Number(result.deleted) || 0
      if (failed.length > 0) {
        const first = failed[0]?.message || text.actionError
        toast.error(
          isEn
            ? `Deleted ${formatNumber(deleted, true)}, could not delete ${formatNumber(
                failed.length,
                true
              )}: ${first}`
            : `${formatNumber(deleted, false)}টি মুছেছে, ${formatNumber(
                failed.length,
                false
              )}টি মোছা যায়নি: ${first}`,
          { duration: 8000 }
        )
      } else if (deleted > 0) {
        toast.success(
          isEn
            ? `${formatNumber(deleted, true)} selected post(s) deleted.`
            : `${formatNumber(deleted, false)}টি নির্বাচিত পোস্ট মুছে ফেলা হয়েছে।`
        )
      } else {
        toast(text.postsDeleted, { icon: 'ℹ️' })
      }
    } catch (error) {
      toast.error(error?.message || text.actionError, { duration: 8000 })
    } finally {
      setBusy('')
    }
  }

  if (loading) {
    return (
      <div>
        <AdminPageHeader
          icon={Megaphone}
          title={text.title}
          description={text.subtitle}
        />
        <AdminPanel padded className="flex items-center justify-center gap-2 py-16 text-sm text-gray-500">
          <Loader2 size={18} className="animate-spin" />
          {text.loading}
        </AdminPanel>
      </div>
    )
  }

  if (!data) {
    return (
      <div>
        <AdminPageHeader
          icon={Megaphone}
          title={text.title}
          description={text.subtitle}
        />
        <AdminPanel>
          <AdminEmptyState
            icon={AlertTriangle}
            title={text.loadError}
            action={
              <button
                type="button"
                onClick={() => load()}
                className={ADMIN_BTN_PRIMARY}
              >
                <RefreshCw size={16} /> {text.retry}
              </button>
            }
          />
        </AdminPanel>
      </div>
    )
  }

  const slots = slotTimesFor(draft.postsPerDay)
  const scheduledTabCount = Number(stats.scheduled) || 0
  const tabs = [
    { key: 'scheduled', label: text.tabScheduled, count: scheduledTabCount },
    { key: 'posted', label: text.tabPosted, count: Number(stats.posted) || 0 },
    { key: 'failed', label: text.tabFailed, count: Number(stats.failed) || 0 },
  ]
  const lastRun = data.lastRun
  const lastRunErrors =
    lastRun && Array.isArray(lastRun.errors) ? lastRun.errors : []

  const emptyStateForTab =
    tab === 'scheduled'
      ? {
          icon: CalendarClock,
          title: text.emptyScheduledTitle,
          description: text.emptyScheduledDesc,
        }
      : tab === 'posted'
        ? {
            icon: CheckCircle2,
            title: text.emptyPostedTitle,
            description: text.emptyPostedDesc,
          }
        : {
            icon: AlertTriangle,
            title: text.emptyFailedTitle,
            description: text.emptyFailedDesc,
          }

  return (
    <div>
      <AdminPageHeader
        icon={Megaphone}
        title={text.title}
        description={text.subtitle}
        actions={
          <>
            <button
              type="button"
              onClick={() => load(false)}
              disabled={Boolean(busy)}
              className={ADMIN_BTN_SECONDARY}
            >
              <RefreshCw size={16} /> {text.refresh}
            </button>
            {data.configured ? (
              <button
                type="button"
                onClick={handleTest}
                disabled={Boolean(busy)}
                className={ADMIN_BTN_PRIMARY}
              >
                {busy === 'test' ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <PlugZap size={16} />
                )}
                {busy === 'test' ? text.testing : text.testConnection}
              </button>
            ) : null}
          </>
        }
      />

      <div className="space-y-5">
        {data.configured ? (
          <AdminPanel
            padded
            className="border-emerald-200 bg-emerald-50/50"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200">
                  <CheckCircle2 size={20} />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-gray-900">
                    {text.connectedTitle}
                  </h2>
                  <p className="mt-0.5 text-sm text-gray-600">
                    {text.connectedDesc}
                  </p>
                  <div
                    className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600"
                    data-no-i18n
                  >
                    <span>
                      <span className="font-medium text-gray-700">
                        {text.pageId}:
                      </span>{' '}
                      {data.pageId}
                    </span>
                    {pageInfo ? (
                      <>
                        <span>
                          <span className="font-medium text-gray-700">
                            {text.pageName}:
                          </span>{' '}
                          {pageInfo.name || '—'}
                        </span>
                        {pageInfo.fanCount > 0 ? (
                          <span>
                            <span className="font-medium text-gray-700">
                              {text.fans}:
                            </span>{' '}
                            {formatNumber(pageInfo.fanCount, isEn)}
                          </span>
                        ) : null}
                        {pageInfo.link ? (
                          <a
                            href={pageInfo.link}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#EF4A23] hover:underline"
                          >
                            {text.viewFb} <ExternalLink size={12} />
                          </a>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                  {connectionError ? (
                    <p
                      className="mt-2 flex items-start gap-1.5 text-xs text-red-600"
                      data-no-i18n
                    >
                      <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                      <span>{connectionError}</span>
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          </AdminPanel>
        ) : (
          <SetupGuide text={text} />
        )}

        <AdminPanel padded>
          <AdminSectionHeader
            title={text.settingsTitle}
            description={text.settingsDesc}
          />
          <div className="mt-4 space-y-4">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={Boolean(draft.autoFill)}
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    autoFill: event.target.checked,
                  }))
                }
                className="mt-0.5 h-5 w-5 shrink-0 rounded border-gray-300 accent-[#EF4A23]"
              />
              <span>
                <span className="block text-sm font-semibold text-gray-900">
                  {text.autoFillTitle}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-gray-500">
                  {text.autoFillDesc}
                </span>
              </span>
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label className={ADMIN_LABEL_CLASS} htmlFor="social-days">
                  {text.daysLabel}
                </label>
                <select
                  id="social-days"
                  value={draft.days}
                  onChange={(event) =>
                    setDraft((prev) => ({
                      ...prev,
                      days: Number(event.target.value),
                    }))
                  }
                  className={ADMIN_INPUT_CLASS}
                >
                  {Array.from({ length: 14 }, (_, index) => index + 1).map(
                    (value) => (
                      <option key={value} value={value}>
                        {formatNumber(value, isEn)} {text.daysSuffix}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="min-w-0">
                <label className={ADMIN_LABEL_CLASS} htmlFor="social-per-day">
                  {text.perDayLabel}
                </label>
                <select
                  id="social-per-day"
                  value={draft.postsPerDay}
                  onChange={(event) =>
                    setDraft((prev) => ({
                      ...prev,
                      postsPerDay: Number(event.target.value),
                    }))
                  }
                  className={ADMIN_INPUT_CLASS}
                >
                  {[1, 2, 3, 4].map((value) => (
                    <option key={value} value={value}>
                      {formatNumber(value, isEn)} {text.perDaySuffix}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p className="text-xs text-gray-500">
              {text.slotsNote}:{' '}
              <span className="font-medium text-gray-700" data-no-i18n>
                {slots.join(' • ')}
              </span>
            </p>

            <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4">
              <button
                type="button"
                onClick={handleSaveSettings}
                disabled={Boolean(busy) || !settingsDirty}
                className={ADMIN_BTN_SECONDARY}
              >
                {busy === 'settings' ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Settings2 size={16} />
                )}
                {busy === 'settings' ? text.saving : text.saveSettings}
              </button>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={Boolean(busy)}
                className={ADMIN_BTN_PRIMARY}
              >
                {busy === 'generate' ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Plus size={16} />
                )}
                {busy === 'generate' ? text.generating : text.generate}
              </button>
            </div>

            <div className="rounded-lg border border-gray-200 bg-gray-50/70 px-3.5 py-3 text-xs leading-relaxed text-gray-600">
              <p className="flex items-center gap-1.5 font-semibold text-gray-700">
                <Clock size={13} /> {text.lastRun}
              </p>
              {lastRun ? (
                <div className="mt-1" data-no-i18n>
                  <p>
                    {formatDateTime(lastRun.at, isEn)} •{' '}
                    {lastRun.mode === 'auto'
                      ? text.modeAuto
                      : text.modeReconcile}{' '}
                    •{' '}
                    {isEn
                      ? `created ${formatNumber(lastRun.generated, true)} • scheduled ${formatNumber(
                          lastRun.synced,
                          true
                        )} • failed ${formatNumber(lastRun.failed, true)} • pending ${formatNumber(
                          lastRun.pending,
                          true
                        )}`
                      : `তৈরি ${formatNumber(lastRun.generated, false)} • schedule ${formatNumber(
                          lastRun.synced,
                          false
                        )} • ব্যর্থ ${formatNumber(lastRun.failed, false)} • বাকি ${formatNumber(
                          lastRun.pending,
                          false
                        )}`}
                  </p>
                  {lastRunErrors.length > 0 ? (
                    <p className="mt-1 text-red-600">
                      {text.runErrors}: {lastRunErrors.join(' | ')}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="mt-1">{text.neverRun}</p>
              )}
              <p className="mt-1 text-gray-400">{text.cronNote}</p>
            </div>
          </div>
        </AdminPanel>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <AdminStatCard
            icon={CalendarClock}
            label={text.statScheduled}
            value={formatNumber(stats.scheduled, isEn)}
          />
          <AdminStatCard
            icon={CheckCircle2}
            label={text.statOnFb}
            value={formatNumber(stats.scheduledOnFb, isEn)}
            tone="blue"
          />
          <AdminStatCard
            icon={Clock}
            label={text.statPending}
            value={formatNumber(stats.pending, isEn)}
            tone="amber"
          />
          <AdminStatCard
            icon={Megaphone}
            label={text.statPosted}
            value={formatNumber(stats.posted, isEn)}
            tone="green"
          />
          <AdminStatCard
            icon={AlertTriangle}
            label={text.statFailed}
            value={formatNumber(stats.failed, isEn)}
            tone="amber"
          />
        </div>

        {data.configured && stats.pending > 0 ? (
          <AdminPanel
            padded
            className="flex flex-col gap-3 border-amber-200 bg-amber-50/70 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                size={18}
                className="mt-0.5 shrink-0 text-amber-600"
              />
              <p className="text-sm leading-relaxed text-amber-900">
                <span className="font-semibold" data-no-i18n>
                  {formatNumber(stats.pending, isEn)}
                </span>{' '}
                {text.pendingSuffix}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSyncAll}
              disabled={Boolean(busy)}
              className={ADMIN_BTN_PRIMARY}
            >
              {busy === 'sync' ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Send size={16} />
              )}
              {busy === 'sync' ? text.syncing : text.syncAll}
            </button>
          </AdminPanel>
        ) : data.configured && stats.scheduled > 0 ? (
          <AdminPanel
            padded
            className="flex flex-col gap-3 border-emerald-200 bg-emerald-50/60 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="flex items-center gap-2 text-sm text-emerald-900">
              <CheckCircle2 size={17} className="shrink-0 text-emerald-600" />
              {isEn
                ? `${formatNumber(
                    stats.scheduledOnFb,
                    true
                  )} upcoming post(s) are scheduled on Facebook.`
                : `${formatNumber(
                    stats.scheduledOnFb,
                    false
                  )}টি আসন্ন পোস্ট Facebook-এ schedule করা আছে।`}
            </p>
          </AdminPanel>
        ) : null}

        <AdminPanel>
          <div className="border-b border-gray-100 px-4 py-4 sm:px-5">
            <AdminSectionHeader
              title={text.queueTitle}
              description={text.queueDesc}
            />
          </div>
          <div className="flex flex-col gap-3 border-b border-gray-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex flex-wrap gap-1.5">
              {tabs.map((item) => {
                const active = tab === item.key
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setTab(item.key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-[#EF4A23] text-white shadow-sm'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    {item.label}
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-white text-gray-600'
                      }`}
                    >
                      {formatNumber(item.count, isEn)}
                    </span>
                  </button>
                )
              })}
            </div>
            {tab === 'scheduled' && visiblePosts.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-gray-600">
                  <input
                    type="checkbox"
                    checked={allScheduledSelected}
                    onChange={toggleSelectAll}
                    disabled={Boolean(busy)}
                    className="h-4 w-4 rounded border-gray-300 accent-[#EF4A23]"
                  />
                  {text.selectAll}
                </label>
                {selectedScheduledIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    disabled={Boolean(busy)}
                    className={SMALL_DANGER}
                  >
                    {busy === 'delete-selected' ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                    {text.deleteSelected} (
                    {formatNumber(selectedScheduledIds.length, isEn)})
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          <div className="space-y-3 p-4 sm:p-5">
            {visiblePosts.length > 0 ? (
              visiblePosts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  text={text}
                  isEn={isEn}
                  configured={data.configured}
                  busy={busy}
                  onEdit={openEdit}
                  onPostNow={handlePostNow}
                  onDelete={handleDelete}
                  selectable={tab === 'scheduled'}
                  selected={selectedScheduledIds.includes(post.id)}
                  onToggleSelect={toggleSelectPost}
                />
              ))
            ) : (
              <AdminEmptyState
                icon={emptyStateForTab.icon}
                title={emptyStateForTab.title}
                description={emptyStateForTab.description}
                action={
                  tab === 'scheduled' ? (
                    <button
                      type="button"
                      onClick={handleGenerate}
                      disabled={Boolean(busy)}
                      className={ADMIN_BTN_PRIMARY}
                    >
                      {busy === 'generate' ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <Plus size={16} />
                      )}
                      {busy === 'generate' ? text.generating : text.generate}
                    </button>
                  ) : null
                }
              />
            )}
          </div>
        </AdminPanel>
      </div>

      <AdminModal
        open={Boolean(editing)}
        onClose={() => {
          if (busy !== 'edit') setEditing(null)
        }}
        title={text.editTitle}
        subtitle={text.editSubtitle}
        icon={Pencil}
        maxWidth="max-w-2xl"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              disabled={busy === 'edit'}
              className={ADMIN_BTN_SECONDARY}
            >
              {text.cancel}
            </button>
            <button
              type="button"
              onClick={handleEditSave}
              disabled={busy === 'edit'}
              className={ADMIN_BTN_PRIMARY}
            >
              {busy === 'edit' ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <CheckCircle2 size={16} />
              )}
              {busy === 'edit' ? text.savingEdit : text.save}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {editing?.fbPostId ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
              {text.rescheduleHint}
            </p>
          ) : null}
          <div>
            <label className={ADMIN_LABEL_CLASS} htmlFor="social-edit-caption">
              {text.captionLabel}
            </label>
            <textarea
              id="social-edit-caption"
              rows={11}
              value={editForm.caption}
              onChange={(event) =>
                setEditForm((prev) => ({
                  ...prev,
                  caption: event.target.value,
                }))
              }
              className={ADMIN_INPUT_CLASS}
              data-no-i18n
            />
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS} htmlFor="social-edit-image">
              {text.imageLabel}
            </label>
            <textarea
              id="social-edit-image"
              rows={3}
              value={editForm.imageUrls}
              onChange={(event) =>
                setEditForm((prev) => ({
                  ...prev,
                  imageUrls: event.target.value,
                }))
              }
              placeholder={'https://...\nhttps://...'}
              className={ADMIN_INPUT_CLASS}
            />
            <p className="mt-1.5 text-xs leading-relaxed text-gray-500">
              {text.imageHint}
            </p>
            {editForm.imageUrls
              .split(/[\r\n,]+/)
              .map((value) => value.trim())
              .filter(Boolean).length ? (
              <div className="mt-2 grid grid-cols-3 gap-2 rounded-lg border border-gray-200 bg-gray-50 p-2 sm:grid-cols-4">
                {[
                  ...new Set(
                    editForm.imageUrls
                      .split(/[\r\n,]+/)
                      .map((value) => value.trim())
                      .filter(Boolean)
                  ),
                ]
                  .slice(0, 10)
                  .map((url, index) => (
                    <div
                      key={`${url}-${index}`}
                      className="overflow-hidden rounded border border-gray-200 bg-white"
                    >
                      <img
                        src={url}
                        alt={`${text.preview} ${index + 1}`}
                        className="h-20 w-full object-cover"
                        data-no-i18n
                      />
                    </div>
                  ))}
              </div>
            ) : null}
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS} htmlFor="social-edit-time">
              {text.timeLabel}
            </label>
            <input
              id="social-edit-time"
              type="datetime-local"
              value={editForm.scheduledAt}
              min={toInputValue(
                new Date(Date.now() + 15 * 60 * 1000).toISOString()
              )}
              onChange={(event) =>
                setEditForm((prev) => ({
                  ...prev,
                  scheduledAt: event.target.value,
                }))
              }
              className={ADMIN_INPUT_CLASS}
            />
            <p className="mt-1.5 text-xs leading-relaxed text-gray-500">
              {text.timeHint}
            </p>
          </div>
        </div>
      </AdminModal>
    </div>
  )
}

export default AdminSocial

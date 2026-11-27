import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  Sun,
  Moon,
  ArrowRight,
  Building2,
  Calculator,
  FileUp,
  Bell,
  CheckCircle2,
  ShieldCheck,
  Clock,
  MapPin,
  Phone,
  Plus,
  Minus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEFAULT_CLOTHING_TYPES, DEFAULT_LAUNDRY_SERVICES } from '../lib/bootstrap';
import { formatMoney, round2 } from '../lib/helpers';

const HERO_IMAGE = '/src/assets/images/laundry_studio_hero_1795496182407.jpg';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
}

const PREVIEW_BRANCHES = [
  {
    name: 'Bole Main Branch (HQ)',
    code: 'NOH-BOLE',
    address: 'Bole Medhanialem, Cameroon St, Addis Ababa',
    phone: '+251 11 662 4890',
    hours: 'Mon–Sat 7:00 AM – 8:00 PM · Sun 9:00 AM – 5:00 PM',
  },
  {
    name: 'Kazanchis Business District',
    code: 'NOH-KAZ',
    address: 'Guinea Conakry St, Near ECA, Addis Ababa',
    phone: '+251 11 554 7120',
    hours: 'Mon–Sat 7:30 AM – 7:30 PM',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenAuth }) => {
  const { theme, toggleTheme } = useApp();
  const [imgFailed, setImgFailed] = useState(false);

  // Interactive ETB cost estimator state
  const [selectedServiceId, setSelectedServiceId] = useState(DEFAULT_LAUNDRY_SERVICES[0].serviceId);
  const [quantities, setQuantities] = useState<Record<string, number>>({
    ct_shirt: 3,
    ct_trouser: 2,
    ct_suit: 1,
  });

  const featuredGarments = useMemo(() => DEFAULT_CLOTHING_TYPES.slice(0, 6), []);
  const activeService = useMemo(
    () =>
      DEFAULT_LAUNDRY_SERVICES.find((s) => s.serviceId === selectedServiceId) ||
      DEFAULT_LAUNDRY_SERVICES[0],
    [selectedServiceId]
  );

  const estimate = useMemo(() => {
    let itemsTotal = 0;
    let totalPieces = 0;
    for (const ct of featuredGarments) {
      const qty = quantities[ct.typeId] || 0;
      if (qty > 0) {
        totalPieces += qty;
        itemsTotal += round2(ct.basePrice * activeService.priceMultiplier) * qty;
      }
    }
    const surcharge = totalPieces > 0 ? activeService.flatSurcharge : 0;
    return {
      totalPieces,
      itemsTotal: round2(itemsTotal),
      surcharge,
      grandTotal: round2(itemsTotal + surcharge),
    };
  }, [featuredGarments, quantities, activeService]);

  const adjustQty = (typeId: string, delta: number) => {
    setQuantities((prev) => ({
      ...prev,
      [typeId]: Math.max(0, Math.min(50, (prev[typeId] || 0) + delta)),
    }));
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display font-bold text-base leading-none">Noh Laundry</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Multi-Branch Garment Care
              </p>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#estimator" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              Price Estimator
            </a>
            <a href="#workflow" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              How It Works
            </a>
            <a href="#branches" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              Branches
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
            >
              Get Started
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Architectural Split Hero */}
      <section className="relative overflow-hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-semibold tracking-wider uppercase text-blue-600 dark:text-blue-400">
              Noh Laundry · Addis Ababa Multi-Branch Network
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.1] [text-wrap:balance]">
              Professional laundry care, tracked from drop-off to pickup.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              Submit orders online across Noh Laundry branches, see transparent ETB pricing before
              checkout, upload your bank or Telebirr payment receipt, and get notified the moment
              your garments are ready for pickup.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
              >
                Create Customer Account
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              >
                Staff &amp; Admin Sign In
              </button>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-6 border-t border-slate-200 dark:border-slate-800">
              <div>
                <p className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  8 Stages
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Live garment tracking
                </p>
              </div>
              <div>
                <p className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  8h – 48h
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Express &amp; standard
                </p>
              </div>
              <div>
                <p className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  Instant SMS
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Ready-for-pickup alerts
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 aspect-[4/3] bg-slate-900">
              {!imgFailed ? (
                <img
                  src={HERO_IMAGE}
                  alt="Noh Laundry commercial garment care studio"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-blue-800 via-slate-900 to-slate-950" />
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent p-6 text-white">
                <p className="text-xs font-medium text-blue-300">Centralized Cloud Operations</p>
                <p className="font-display text-lg font-semibold mt-0.5">
                  Super Admin · Branch Admin · Employees · Accountants · Customers
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Live ETB Price Estimator */}
      <section id="estimator" className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Transparent Pricing
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold mt-1">
                Estimate your laundry order in seconds
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Choose a service tier and adjust garment quantities to preview live ETB pricing.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {DEFAULT_LAUNDRY_SERVICES.map((srv) => (
                <button
                  key={srv.serviceId}
                  type="button"
                  onClick={() => setSelectedServiceId(srv.serviceId)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    selectedServiceId === srv.serviceId
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {srv.name} ({srv.priceMultiplier}×)
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {featuredGarments.map((ct) => {
                const qty = quantities[ct.typeId] || 0;
                const unitPrice = round2(ct.basePrice * activeService.priceMultiplier);
                return (
                  <div
                    key={ct.typeId}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold">{ct.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        {formatMoney(unitPrice, 'ETB')} / item
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => adjustQty(ct.typeId, -1)}
                        aria-label={`Decrease ${ct.name}`}
                        className="w-7 h-7 rounded-md border border-slate-300 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center font-mono text-sm font-semibold tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustQty(ct.typeId, 1)}
                        aria-label={`Increase ${ct.name}`}
                        className="w-7 h-7 rounded-md bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Calculator className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display font-bold text-base">Estimated Order Summary</h3>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {activeService.expectedHours}h turnaround
              </span>
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Selected Service</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {activeService.name}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Total Pieces</span>
                <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                  {estimate.totalPieces} items
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Garments Subtotal</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(estimate.itemsTotal, 'ETB')}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Service Surcharge</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(estimate.surcharge, 'ETB')}
                </span>
              </div>
              <div className="flex justify-between items-baseline pt-4 border-t border-slate-200 dark:border-slate-800">
                <span className="font-bold">Estimated Total</span>
                <span className="font-display text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  {formatMoney(estimate.grandTotal, 'ETB')}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
            >
              Sign In to Place This Order
            </button>
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
              16+ garment categories including suits, traditional attire, blankets, and curtains
              available inside the Customer Portal.
            </p>
          </div>
        </div>
      </section>

      {/* Workflow Section */}
      <section
        id="workflow"
        className="py-16 bg-white dark:bg-slate-900/60 border-y border-slate-200 dark:border-slate-800"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              End-to-End Operations
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold mt-1">
              Built for fast drop-off, verified payments, and timely pickup
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                icon: Building2,
                title: '1. Select Your Branch',
                desc: 'Pick your nearest Noh Laundry location and choose garments with automatic ETB pricing.',
              },
              {
                icon: FileUp,
                title: '2. Upload Payment Receipt',
                desc: 'Pay via Telebirr, CBE, or bank transfer and upload your receipt photo or PDF for admin verification.',
              },
              {
                icon: CheckCircle2,
                title: '3. Track Every Stage',
                desc: 'Follow your order live from Payment Verified through Washing, Drying, Finished, and Ready for Pickup.',
              },
              {
                icon: Bell,
                title: '4. Instant Pickup Alert',
                desc: 'Receive an automated SMS and in-app notification with branch phone details when clothes are ready.',
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                >
                  <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display font-bold text-base">{step.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Branches Preview */}
      <section id="branches" className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Our Locations
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold mt-1">
              Noh Laundry Branches
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            Open Portal to view all live branches
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {PREVIEW_BRANCHES.map((branch) => (
            <div
              key={branch.code}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-lg">{branch.name}</h3>
                <span className="font-mono text-xs px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {branch.code}
                </span>
              </div>
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                <p className="flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  {branch.address}
                </p>
                <p className="flex items-center gap-2 font-mono">
                  <Phone className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  {branch.phone}
                </p>
                <p className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  {branch.hours}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Noh Laundry — Multi-Branch Laundry Management Platform</span>
          </div>
          <span>© {new Date().getFullYear()} Noh Laundry PLC. All rights reserved.</span>
        </div>
      </footer>
    </div>
  );
};

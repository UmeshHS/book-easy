import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { slugifyBusinessName } from '../lib/scheduling';
import { BUSINESS_CATEGORIES, CURRENCIES, SHORT_DAY_NAMES, TIMEZONES } from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import type { Business } from '../types/bookeasy';
import { Button, Card, FieldLabel, Input, Select, Textarea } from '../components/ui/primitives';

export function OnboardingPage() {
  const { profile, appendBusiness } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [category, setCategory] = useState(BUSINESS_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [email, setEmail] = useState(profile?.email || '');
  const [address, setAddress] = useState('');
  const [country, setCountry] = useState('India');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [currency, setCurrency] = useState('INR');
  const [workingDays, setWorkingDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [openTime, setOpenTime] = useState('09:00');
  const [closeTime, setCloseTime] = useState('18:00');
  const [submitting, setSubmitting] = useState(false);

  const computedSlug = slugifyBusinessName(slug || name || 'my-business');

  const toggleDay = (day: number) => {
    setWorkingDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const handleNext = () => {
    if (step === 1) {
      if (name.trim().length < 2) {
        toast.error('Please enter your business name.');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (!phone.trim() || !email.trim() || !address.trim()) {
        toast.error('Please enter your phone, business email, and address.');
        return;
      }
      setStep(3);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      handleNext();
      return;
    }
    if (workingDays.length === 0) {
      toast.error('Select at least one open working day.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ business: Business }>('/api/businesses', {
        method: 'POST',
        body: {
          name,
          slug: computedSlug,
          category,
          description,
          phone,
          email,
          address,
          country,
          timezone,
          currency,
          workingDays,
          openTime,
          closeTime,
        },
      });
      appendBusiness(res.business);
      toast.success(`${res.business.name} is live!`);
      navigate('/dashboard');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to complete onboarding.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-12 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <span className="font-display text-xl font-bold text-slate-900 dark:text-white">
            BookEasy
          </span>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            Step {step} of 3
          </span>
        </div>

        <div className="mb-6">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Set up your business booking workspace
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            We will generate your unique public booking page and default schedule automatically.
          </p>
        </div>

        {/* Step progress indicator */}
        <div className="grid grid-cols-3 gap-2 mb-6">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={`h-1.5 rounded-full transition-colors ${
                s <= step ? 'bg-blue-600' : 'bg-slate-200 dark:bg-slate-800'
              }`}
            />
          ))}
        </div>

        <Card className="p-6 sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            {step === 1 && (
              <>
                <div>
                  <FieldLabel htmlFor="ob-name" required>
                    Business Name
                  </FieldLabel>
                  <Input
                    id="ob-name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Urban Salon & Skin Studio"
                  />
                </div>

                <div>
                  <FieldLabel htmlFor="ob-slug">Public Booking URL Slug</FieldLabel>
                  <div className="flex items-center rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-950">
                    <span className="px-3 text-xs font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      bookeasy.com/book/
                    </span>
                    <input
                      id="ob-slug"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      placeholder={computedSlug}
                      className="flex-1 h-10 bg-white dark:bg-slate-900 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Preview: <span className="font-mono">/book/{computedSlug}</span>
                  </p>
                </div>

                <div>
                  <FieldLabel htmlFor="ob-category" required>
                    Business Category
                  </FieldLabel>
                  <Select
                    id="ob-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {BUSINESS_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <FieldLabel htmlFor="ob-desc">Short Description</FieldLabel>
                  <Textarea
                    id="ob-desc"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Briefly describe your services and what clients can expect..."
                  />
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel htmlFor="ob-phone" required>
                      Business Phone
                    </FieldLabel>
                    <Input
                      id="ob-phone"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98201 44210"
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="ob-email" required>
                      Business Email
                    </FieldLabel>
                    <Input
                      id="ob-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="hello@business.in"
                    />
                  </div>
                </div>

                <div>
                  <FieldLabel htmlFor="ob-address" required>
                    Street Address / Location
                  </FieldLabel>
                  <Input
                    id="ob-address"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="100 Feet Road, Indiranagar, Bengaluru"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <FieldLabel htmlFor="ob-country" required>
                      Country
                    </FieldLabel>
                    <Input
                      id="ob-country"
                      required
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="ob-tz" required>
                      Time Zone
                    </FieldLabel>
                    <Select
                      id="ob-tz"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                    >
                      {TIMEZONES.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <FieldLabel htmlFor="ob-currency" required>
                      Currency
                    </FieldLabel>
                    <Select
                      id="ob-currency"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div>
                  <FieldLabel required>Working Days</FieldLabel>
                  <div className="grid grid-cols-7 gap-2 mt-1">
                    {SHORT_DAY_NAMES.map((label, idx) => {
                      const active = workingDays.includes(idx);
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => toggleDay(idx)}
                          aria-pressed={active}
                          className={`h-10 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel htmlFor="ob-open" required>
                      Opening Time
                    </FieldLabel>
                    <Input
                      id="ob-open"
                      type="time"
                      required
                      value={openTime}
                      onChange={(e) => setOpenTime(e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="ob-close" required>
                      Closing Time
                    </FieldLabel>
                    <Input
                      id="ob-close"
                      type="time"
                      required
                      value={closeTime}
                      onChange={(e) => setCloseTime(e.target.value)}
                    />
                  </div>
                </div>

                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <p className="font-medium text-slate-900 dark:text-white">Ready to launch:</p>
                  <p>
                    {name} · {category} · {currency} ({timezone})
                  </p>
                  <p className="font-mono text-blue-600 dark:text-blue-400">
                    Public URL: /book/{computedSlug}
                  </p>
                </div>
              </>
            )}

            <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
              {step > 1 ? (
                <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>
                  <ArrowLeft className="w-4 h-4" />
                  Previous
                </Button>
              ) : (
                <div />
              )}

              {step < 3 ? (
                <Button key="onboarding-continue" type="button" onClick={handleNext}>
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </Button>
              ) : (
                <Button key="onboarding-submit" type="submit" loading={submitting}>
                  <Check className="w-4 h-4" />
                  Launch Workspace
                </Button>
              )}
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}

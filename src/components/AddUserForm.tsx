'use client';

import { useState } from 'react';
import { addUser } from '@/app/actions';

const USER_ROLES = ['Admin', 'VDA', 'VDA Researcher'] as const;

export default function AddUserForm() {
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<string>('VDA Researcher');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setResult(null);

    const response = await addUser(name.trim(), email.trim().toLowerCase(), role);
    setResult(response);
    setIsSubmitting(false);

    if (response.success) {
      setName('');
      setEmail('');
      setRole('VDA Researcher');
    }
  };

  const handleClose = () => {
    setIsOpen(false);
    setResult(null);
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="group w-full bg-gradient-to-br from-emerald-600/20 to-emerald-700/10 hover:from-emerald-600/30 hover:to-emerald-700/20 border border-emerald-500/20 hover:border-emerald-500/40 rounded-xl p-6 transition-all text-left"
      >
        <div className="flex items-center gap-4 mb-4">
          <div className="w-10 h-10 rounded-lg bg-emerald-500 flex items-center justify-center">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-foreground group-hover:text-emerald-400 transition-colors">
            Add New User
          </h3>
        </div>
        <p className="text-foreground-secondary text-sm">
          Invite a new team member by adding their name, email, and role.
        </p>
      </button>
    );
  }

  return (
    <div className="bg-background-elevated rounded-2xl border border-border p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
          <svg className="w-5 h-5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
          </svg>
          Add New User
        </h2>
        <button
          onClick={handleClose}
          className="p-1.5 rounded-lg text-foreground-tertiary hover:text-foreground hover:bg-background-tertiary transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="add-user-name" className="block text-sm font-medium text-foreground-secondary mb-1.5">
            Name
          </label>
          <input
            id="add-user-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Krishna Dasa"
            className="w-full px-4 py-2.5 rounded-xl bg-background-tertiary border border-border text-foreground placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500 transition-colors"
          />
        </div>

        <div>
          <label htmlFor="add-user-email" className="block text-sm font-medium text-foreground-secondary mb-1.5">
            Email
          </label>
          <input
            id="add-user-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="e.g. user@gmail.com"
            className="w-full px-4 py-2.5 rounded-xl bg-background-tertiary border border-border text-foreground placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500 transition-colors"
          />
        </div>

        <div>
          <label htmlFor="add-user-role" className="block text-sm font-medium text-foreground-secondary mb-1.5">
            Role
          </label>
          <select
            id="add-user-role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="w-full px-4 py-2.5 rounded-xl bg-background-tertiary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500 transition-colors"
          >
            {USER_ROLES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>

        {result && (
          <div className={`px-4 py-3 rounded-xl text-sm ${
            result.success
              ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
              : 'bg-red-500/10 border border-red-500/20 text-red-400'
          }`}>
            {result.message}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 disabled:from-emerald-500/50 disabled:to-emerald-600/50 text-white font-semibold py-3 px-6 rounded-xl transition-all shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 disabled:shadow-none disabled:cursor-not-allowed"
        >
          {isSubmitting ? 'Adding User...' : 'Add User'}
        </button>
      </form>
    </div>
  );
}

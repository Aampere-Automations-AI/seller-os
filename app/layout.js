import './globals.css';
import AppShell from '@/components/AppShell';

export const metadata = {
  title: 'Seller OS',
  description: "Aampere's seller journey dashboard: conversion from first visit to payout and back.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><AppShell>{children}</AppShell></body>
    </html>
  );
}

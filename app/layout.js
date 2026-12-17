import './globals.css';

export const metadata = {
  title: 'Seller OS',
  description: "Aampere's seller journey dashboard: conversion from first visit to payout and back.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

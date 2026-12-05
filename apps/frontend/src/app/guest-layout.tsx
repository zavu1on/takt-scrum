import { Outlet } from 'react-router';

export function GuestLayout() {
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-4 py-8">
      <Outlet />
    </div>
  );
}

import { ApiStatus } from '@/features/health/api-status';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';

export function HomePage() {
  return (
    <Card className="max-w-sm">
      <CardHeader>
        <CardTitle>Состояние системы</CardTitle>
      </CardHeader>
      <CardContent>
        <ApiStatus />
      </CardContent>
    </Card>
  );
}

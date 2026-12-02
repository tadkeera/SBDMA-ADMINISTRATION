'use client';
import { Result, Button } from 'antd';
import Link from 'next/link';

export default function NotFound() {
  return (
    <Result
      status="404"
      title="الصفحة غير موجودة"
      subTitle="الرابط الذي طلبته غير متاح. قد تكون هذه الميزة قيد التنفيذ في المراحل التالية."
      extra={<Link href="/"><Button type="primary">العودة للرئيسية</Button></Link>}
    />
  );
}

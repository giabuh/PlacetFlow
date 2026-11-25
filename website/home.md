---
layout: home

hero:
  name: PlacetFlow Docs
  text: Mỗi chữ ký đều có căn cứ
  tagline: Tài liệu chính thức của nền tảng quy trình số nguồn mở DX-OS Open-Core — xem trước tác động liên phòng, duyệt có căn cứ và niêm phong bằng chứng SHA-256 kèm mã QR.
  image:
    src: /logo.svg
    alt: Logo PlacetFlow
  actions:
    - theme: brand
      text: Bắt đầu & Chấm thi OLP
      link: /guides/JUDGING_GUIDE
    - theme: alt
      text: Dùng thử trực tuyến
      link: https://placetflow.hutech.online:8443
    - theme: alt
      text: Mã nguồn GitHub
      link: https://github.com/giabuh/PlacetFlow

features:
  - icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>'
    title: Hướng dẫn chấm thi OLP 2026
    details: Bảng đối chiếu 100 điểm theo đề thi DX-OS Open-Core, hướng dẫn chạy nhanh 1 lệnh Docker và bộ lệnh kiểm thử.
    link: /guides/JUDGING_GUIDE
    linkText: Xem bảng đối chiếu
  - icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>'
    title: Kiến trúc 3 tầng & 14 ADR
    details: Tầng 1 lõi không giao diện 100% giấy phép OSI, Tầng 2 đủ 4 không gian H–P–D–I và 14 quyết định kiến trúc mở.
    link: /ARCHITECTURE
    linkText: Đọc kiến trúc
  - icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>'
    title: Đồ thị tổ chức & W3C JSON-LD 1.1
    details: Nối dữ liệu xuyên 4 phòng ban không bắt bỏ phần mềm cũ, xuất chuẩn W3C JSON-LD 1.1 và ETSI NGSI-LD.
    link: /PROBLEM
    linkText: Xem bài toán & điểm mới
  - icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/></svg>'
    title: Tầng 3 Cắm–Rút & Plugin Ed25519
    details: Mở rộng bằng Gói ngành không viết SQL và Plugin chạy tách tiến trình qua pluginBroker + Flowable external-worker.
    link: /guides/VIET_PLUGIN
    linkText: Hướng dẫn viết plugin
  - icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>'
    title: AI Human-in-the-loop & Holdout
    details: AI mặc định chạy tại chỗ bằng Ollama, kiểm chéo mọi con số và trích dẫn trước khi hiển thị kèm bộ đo độc lập.
    link: /AI_EVALUATION
    linkText: Xem số đo AI
  - icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></svg>'
    title: Triển khai thực tế & Lộ trình
    details: Hướng dẫn cài bản sạch cho tổ chức khác (--sach), vận hành HTTPS và lộ trình phát triển mã nguồn mở.
    link: /du-an/ROADMAP
    linkText: Xem lộ trình
---

<!-- SPDX-License-Identifier: Apache-2.0 -->

<div class="pf-showcase">
  <div class="pf-showcase-head">
    <h2>Xem trước tác động liên phòng trước khi bấm ký</h2>
    <p>Toàn bộ tài liệu trên cổng này được đồng bộ trực tiếp từ thư mục <code>docs/</code> trong kho mã nguồn <b>giabuh/PlacetFlow</b> theo giấy phép Apache-2.0 &amp; chuẩn REUSE 3.3.</p>
  </div>
  <figure class="pf-shot">
    <img src="../docs/design/anh-duyet-ho-so.png" alt="Màn hình Trưởng phòng duyệt Đề nghị mua sắm trên PlacetFlow kèm bảng Tác động nếu duyệt"/>
    <figcaption>Luồng mua sắm thực tế: ngân sách còn lại, lịch sử nhà cung cấp và cảnh báo chéo phòng đặt sẵn ngay lúc quyết định.</figcaption>
  </figure>
</div>

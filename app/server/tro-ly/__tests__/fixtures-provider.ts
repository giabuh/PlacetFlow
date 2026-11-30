// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Minimal BPMN XML fixture with screeningCriteria for web-provider.test.ts preflight screening verification.
export const BUNDLED_BPMN = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
  xmlns:flowable="http://flowable.org/bpmn" targetNamespace="http://placetflow.local/test">
  <process id="mua-sam" name="Đề nghị mua sắm" isExecutable="true">
    <dataObject id="screeningCriteria" name="screeningCriteria" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>Chi sai mục đích hoặc vượt thẩm quyền</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="screeningFields" name="screeningFields" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>title,note</flowable:value></extensionElements>
    </dataObject>
    <startEvent id="start">
      <extensionElements>
        <flowable:formProperty id="title" name="Nội dung đề nghị" type="string" required="true"/>
        <flowable:formProperty id="loaiChi" name="Loại chi" type="enum" required="true">
          <flowable:value id="thiet-bi" name="Thiết bị"/>
          <flowable:value id="van-phong-pham" name="Văn phòng phẩm"/>
        </flowable:formProperty>
        <flowable:formProperty id="soTien" name="Số tiền (đồng)" type="long" required="true"/>
        <flowable:formProperty id="mstNcc" name="Mã số thuế nhà cung cấp" type="string" required="true"/>
        <flowable:formProperty id="note" name="Thuyết minh" type="string"/>
      </extensionElements>
    </startEvent>
    <endEvent id="end"/>
    <sequenceFlow id="f1" sourceRef="start" targetRef="end"/>
  </process>
</definitions>`

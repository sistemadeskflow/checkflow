/**
 * JDF no formato que o Metrics (IQuote JDF Connector) grava — reduzido e com dados fictícios.
 * Capa 4x0 com verniz UV + miolo dividido em 2 cadernos de 16p 4x4 + guarda 4x2.
 */
export function jdfExemplo(op = 'T10001') {
  const parte = (id: string, nome: string, productType: string, npage: number, frente: string[], verso: string[], papel: string) => `
  <JDF Type="Product" ID="PRD_${id}" DescriptiveName="${nome}" Status="Waiting">
    <ResourceLinkPool>
      <ComponentLink Usage="Output" rRef="CMP_${id}" Amount="1050"/>
    </ResourceLinkPool>
    <ResourcePool>
      <RunList ID="RLD_${id}" DescriptiveName="${nome}" Class="Parameter" NPage="${npage}"/>
      <StrippingParams ID="SPM_${id}" Class="Parameter">
        <StrippingParams DescriptiveName="Impressao ${verso.length ? 'REV' : 'F'} ${frente.filter((c) => !c.startsWith('VERNIZ')).length}x${verso.length}-1" SheetName="Folha_${id}">
          <MediaRef rRef="${papel}"/>
          <StripCellParams TrimSize="470.55 564.09"${productType === 'FrontCover' ? ' Spine="28.35"' : ''}/>
        </StrippingParams>
      </StrippingParams>
      <ExposedMedia ID="EMP_${id}" Class="Handling">
        <ExposedMedia SheetName="Folha_${id}">
          <ExposedMedia Side="Front">${frente.map((s) => `<ExposedMedia Separation="${s}"/>`).join('')}</ExposedMedia>
          ${verso.length ? `<ExposedMedia Side="Back">${verso.map((s) => `<ExposedMedia Separation="${s}"/>`).join('')}</ExposedMedia>` : ''}
        </ExposedMedia>
      </ExposedMedia>
    </ResourcePool>
  </JDF>`;
  const cmyk = ['Black', 'Magenta', 'Yellow', 'Cyan'];
  return `<?xml version="1.0" encoding="UTF-8"?>
<JDF xmlns="http://www.CIP4.org/JDFSchema_1_1" Type="Product" ID="JOB_${op}" JobID="${op}" DescriptiveName="LIVRO EXEMPLO" Version="1.3">
  <ResourceLinkPool>
    <ComponentLink Usage="Output" rRef="CMP_FINAL" Amount="1000"/>
  </ResourceLinkPool>
  <ResourcePool>
    <NodeInfo ID="NIF" Class="Parameter" LastEnd="2027-02-01T14:00:00-03:00"/>
    <CustomerInfo ID="CIF" Class="Parameter" CustomerJobName="LIVRO EXEMPLO" CustomerID="123">
      <ContactRef rRef="CTC"/>
    </CustomerInfo>
    <Contact ID="CTC" Class="Parameter" ContactTypes="Customer">
      <PersonRef rRef="PER"/>
      <CompanyRef rRef="CPY"/>
      <ComChannel ChannelType="Phone" Locator="0000000000"/>
    </Contact>
    <Person ID="PER" Class="Parameter" DescriptiveName="Contato Exemplo   "/>
    <Company ID="CPY" Class="Parameter" OrganizationName="EDITORA EXEMPLO LTDA"/>
    <Component ID="CMP_FINAL" Class="Quantity" ProductType="Book" Dimensions="453.54330708 637.79527559 0" DescriptiveName="Livro"/>
    <BindingIntent ID="BDG" Class="Intent"><BindingType DataType="EnumerationSpan" Actual="SoftCover"/></BindingIntent>
    <Media ID="PAP_CAPA" Class="Consumable" MediaType="Paper" Brand="Cartao Supremo" Weight="250"/>
    <Media ID="PAP_MIOLO" Class="Consumable" MediaType="Paper" Brand="Offset" Weight="90"/>
    <Media ID="PLT" Class="Consumable" MediaType="Plate" Brand="Chapa"/>
    <Component ID="CMP_c" Class="Quantity" ProductType="FrontCover"/>
    <Component ID="CMP_m1" Class="Quantity" ProductType="Body"/>
    <Component ID="CMP_m2" Class="Quantity" ProductType="Body"/>
    <Component ID="CMP_g" Class="Quantity" ProductType="Unknown"/>
  </ResourcePool>
  <AuditPool><Created TimeStamp="2026-11-27T10:00:00-03:00" ID="AUC"/></AuditPool>
  ${parte('c', 'Capa  4p', 'FrontCover', 4, [...cmyk, 'VERNIZ UV BRILHO SERIGRAFICO'], [], 'PAP_CAPA')}
  ${parte('m1', 'Miolo 16p - 1', 'Body', 16, cmyk, cmyk, 'PAP_MIOLO')}
  ${parte('m2', 'Miolo 16p - 2', 'Body', 16, cmyk, cmyk, 'PAP_MIOLO')}
  ${parte('g', 'Guarda  8p / 4p', 'Unknown', 8, cmyk, ['Black', 'Cyan'], 'PAP_MIOLO')}
</JDF>`;
}

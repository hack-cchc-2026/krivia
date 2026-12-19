# SMART · v2

SMART es una plataforma web para coordinar las especialidades de un proyecto de
construcción: arquitectura, estructura, climatización y eléctrico. Reúne en un solo
lugar los planos y modelos BIM, los contratos, los plazos y las comunicaciones del
proyecto. Sobre esa información trabajan agentes de IA que detectan conflictos entre
especialidades, proponen soluciones y respaldan cada decisión con la normativa
chilena vigente.

## Problema que resuelve

En un proyecto de construcción cada especialidad trabaja con sus propios planos y
software. Los choques entre especialidades (una viga que cruza un ducto, una
canalización que atraviesa un muro cortafuego) suelen aparecer tarde, cuando
corregirlos cuesta más. Además, las decisiones se toman por chat o correo y no queda
registro de quién decidió qué ni con qué fundamento.

SMART adelanta la detección de esos conflictos, centraliza la coordinación y deja
trazabilidad de cada decisión con su respaldo normativo.

## Funcionalidades

### Auditar DXF
- Carga de planos DXF por especialidad.
- Unificación de formatos y merge de planos de distintas especialidades.
- Auditoría automática del contenido de los planos (capas, elementos, inconsistencias).
- Visor 3D que extruye los planos 2D para revisarlos en volumen.

### Visor BIM
- Lectura de modelos BIM en formato IFC (y RVT).
- Optimización de mallas para que modelos grandes carguen fluido en el navegador.
- Visor 3D del modelo, con superposición de planos 2D sobre él.

### Mesa IA (sala de coordinación)
- Mesa de decisión donde se revisan los conflictos entre especialidades.
- Radar en vivo que muestra el estado y la carga de cada especialista.
- PR de ingeniería: cada propuesta de cambio se revisa y aprueba como una solicitud
  formal, con su impacto por especialidad.
- Motor determinista que evalúa los escenarios de coordinación.
- Apoyo a la decisión con la curva de MacLeamy (el costo de cambiar crece mientras
  avanza el proyecto) y la tarjeta "Papelito Manda" (lo escrito y firmado es lo que
  vale).

### Aprobar
- Bandeja de aprobaciones con los cambios y entregables pendientes de revisión.

### Plazos
- Proyectos con sus hitos y su estado de avance.

### Contratos BEP y memoria institucional
- Editor de contratos BEP (BIM Execution Plan): responsabilidades, entregables y
  estándares de cada especialidad.
- Grafo semántico que relaciona elementos, especialidades, normas y decisiones.
- Memoria institucional: registro consultable de las decisiones tomadas y su fundamento.
- Control de calidad del CDE (entorno común de datos) y seguimiento de contratos.

### WhatsApp (hub de comunicaciones)
- Mensajería con los especialistas por WhatsApp (integración con Twilio).
- Alertas de clash: aviso automático a los especialistas afectados por un choque.
- Click-to-call para llamar directamente a un especialista desde la plataforma.
- Plantillas de mensajes reutilizables.

### Gobernanza (panel de administración)
- Gobernanza BIM y estándar ITBIM del proyecto.
- Configuración de los agentes de IA por especialidad.
- Administración de webhooks de entrada y salida para integrarse con otros sistemas.

## Arquitectura

```
Navegador (React + Vite + Tailwind + three.js)
   │
   ├── Vistas (src/components)       Interfaz de cada sección
   ├── Servicios (src/services)      Cliente API, servicio SmartCota, motor simulado
   └── Motores (src/engine)          DXF, BIM, gobernanza, radar, motor determinista
   │
Servidor Express (server.ts)
   ├── API de comunicaciones          /api/comms/...
   ├── Webhooks                       /api/webhooks/twilio, /api/webhooks/general
   └── Sirve la aplicación (Vite)
   │
Servicios externos
   ├── Gemini (Google)                Modelo de IA de los agentes
   ├── Plataforma agéntica Krivia     Auditoría DXF y GraphRAG normativo
   └── Twilio                         WhatsApp y llamadas
```

Los motores de `src/engine` tienen tests unitarios. La plataforma incluye datos de
ejemplo y un motor simulado, así que se puede usar completa sin conectarse a los
servicios externos.

## Base normativa (RAG)

Los agentes consultan una base de conocimiento con la normativa chilena, organizada
por especialidad:

- **Estructura:** LGUC y OGUC, DS 60 y DS 61, NCh433, NCh3171, NCh1537, NCh432,
  NCh2369, NCh1198.
- **Climatización:** OGUC 4.1.10 y 4.3.x, NCh3308, NCh3309, DS 594, DS 10, DS 66,
  DS 38 y planes de descontaminación.
- **Eléctrico:** normativa SEC (en recopilación).

Los documentos se dividen por artículo o cláusula para que cada decisión cite la
parte exacta de la norma que la respalda.

## Tecnologías

| Capa | Tecnología |
|---|---|
| Interfaz | React 19, TypeScript, Tailwind CSS 4 |
| Build | Vite |
| 3D | three.js |
| Servidor | Node.js, Express |
| IA | Gemini (`@google/genai`) |
| Integraciones | Krivia (DXF y GraphRAG), Twilio (WhatsApp y llamadas) |



## Equipo

| Integrante | Rol | LinkedIn |
|---|---|---|
| Rodrigo Tobar | Arquitecto IA | [luisrodrigotobar](https://www.linkedin.com/in/luisrodrigotobar/) |
| Max Cantero | Desarrollador IA | [max-cantero](https://www.linkedin.com/in/max-cantero/) |
| Claudia Pinto | Arquitecta | [cz-claudiazuniga](https://www.linkedin.com/in/cz-claudiazuniga/) |
| Cristóbal Walters | Data scientist | [cristobal-walters](https://www.linkedin.com/in/cristobal-walters/) |
| Claudio Tapia | Desarrollador IA | [claudio-tapia-c](https://www.linkedin.com/in/claudio-tapia-c/) |
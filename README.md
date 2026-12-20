# SMART · v6

## Bitácora de la v6

En esta etapa SMART pasó de ser un proyecto en desarrollo a una plataforma desplegada
y lista para mostrarse. El foco estuvo en dejar todo funcionando en un entorno real y
en preparar la presentación final.

### Despliegue en Kubernetes
El proyecto completo quedó desplegado en **Kubernetes**, con sus dos piezas
funcionando como servicios independientes:

- **Aplicación principal** (`app_smart`): la plataforma de coordinación, con su
  servidor Node.js/Express y la interfaz en React. Es donde trabajan los agentes de
  climatización, estructura, regulatorio y costos.
- **Página de presentación** (`pagina_comercial_smart`): la página que explica qué es
  SMART y qué problema resuelve, servida con nginx desde su contenedor Docker.

Tener ambas en Kubernetes permite que estén disponibles al mismo tiempo, que cada una
se actualice sin afectar a la otra y que la demo no dependa del computador de ningún
integrante.

El siguiente paso es subir este despliegue a **AWS**, para que la aplicación principal
y la página de presentación queden disponibles en la nube.

### Demo de la presentación
- La demo está terminada. Recorre el flujo de SMART de principio a fin: desde la
  página de presentación hasta la aplicación principal, donde se ve cómo los agentes
  revisan los cambios entre especialidades.

### Preparación de la presentación
- El equipo está preparando la presentación final del proyecto: ordenando el relato,
  ensayando la demo y alineando qué muestra cada integrante.

## Demo del proyecto

Mira el video de la demo de SMART en YouTube: https://youtu.be/tFJanMFjJlc

## Equipo

| Integrante | Rol | LinkedIn |
|---|---|---|
| Rodrigo Tobar | Arquitecto IA | [luisrodrigotobar](https://www.linkedin.com/in/luisrodrigotobar/) |
| Max Cantero | Desarrollador IA | [max-cantero](https://www.linkedin.com/in/max-cantero/) |
| Claudia Pinto | Arquitecta | [cz-claudiazuniga](https://www.linkedin.com/in/cz-claudiazuniga/) |
| Cristóbal Walters | Data scientist | [cristobal-walters](https://www.linkedin.com/in/cristobal-walters/) |
| Claudio Tapia | Desarrollador IA | [claudio-tapia-c](https://www.linkedin.com/in/claudio-tapia-c/) |
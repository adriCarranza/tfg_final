import { NextResponse } from "next/server";
import { conectarDB } from "@/lib/mongodb";
import Plantilla from "@/models/plantilla";
import Usuario from "@/models/usuario";
import Incidencia from "@/models/incidencia";
import Configuracion from "@/models/configuracion";

export async function GET(request: Request){
    try{
        await conectarDB();

        const hoy = new Date;
        const diaSemana = hoy.getDay();
        const diferenciaAlLunes = hoy.getDate() - diaSemana + (diaSemana === 0 ? -6 : 1); //si hoy es 28 y es miercoles, dia semana vale 3 entonces 25 , pero el 25 seria el domingo, luego se suma 1, si es 0 el dia semana entonces quiere decir que es domingo por l tanto seis dias atras estuvo el lunes
        
        const lunes = new Date(hoy.setDate(diferenciaAlLunes)); // ya tenemos el inicio de la semana

        const diasSemana:any = [] //conseguiremos el dia y mes de cada dia de la semana ya que pueden estar en meses distintos

        for(let i = 0; i < 7; i++){
            const d = new Date(lunes);
            d.setDate(lunes.getDate() + i);
            diasSemana.push({
                mes: d.getMonth() + 1, //+1 porque los meses son de 0 a 11 y yo quiero de 1 a 12
                dia: d.getDate()
            });
        }

        const plantillas = await Plantilla.find().populate({
                    path: "usuario",
                    model: Usuario,
                    select: "nombre apellido"
        });

        
        //ahora necesitamos obtener los turnos de la semana de cada empleado

        const totalTurnos = plantillas.filter((p: any) => p.usuario != null).map((p) => { //recorremos la plantilla de un usuario
            
            const turnosSemana = diasSemana.map((fecha: any) => { //recorremos todos los dias de la semana
                const mes = p.meses.find((m: any) => m.mes === fecha.mes); //obtenemos si el usuario tiene ese mes guardado
                if(mes){  //si tiene el mes recorremos los dias hasta encontrar el dia que queremos
                    const dia = mes.dias.find((d: any) => d.dia === fecha.dia) 
                    if(dia) return dia.turno; //si tenemos el dia devolvemos el turno para ese dia
                }
                return "L";
            });

            return{
                id: p.usuario._id,
                nombre: `${p.usuario.nombre} ${p.usuario.apellido}`,
                turnos: turnosSemana
            }
        })
        return NextResponse.json(totalTurnos);
    }catch(error){
        console.error("Error cargando plantilla:", error);
        return NextResponse.json({error: "Fallo en el servidor"}, {status: 500});
    }
}


export async function PUT(request: Request) {
    try{
        await conectarDB();

        const {usuario_id, indiceDia, nuevoTurno} = await request.json();
        const hoy = new Date();
        const diaSemana = hoy.getDay();
        const diferenciaAlLunes = hoy.getDate() - diaSemana + (diaSemana === 0 ? -6 : 1);

        const fechaAModificar = new Date(hoy.setDate(diferenciaAlLunes));
        fechaAModificar.setDate(fechaAModificar.getDate() + indiceDia);

        const mes = fechaAModificar.getMonth() + 1;
        const dia = fechaAModificar.getDate(); 

        const plantilla = await Plantilla.findOne({usuario: usuario_id});
        if(!plantilla){
            return NextResponse.json({error: "Plantilla no encontrada"});
        }

        const mesPlantilla = plantilla.meses.find((m: any) => m.mes === mes)
        if(mesPlantilla){
            const diaPlantilla = mesPlantilla.dias.find((d:any) => d.dia === dia);
            if(diaPlantilla){
                diaPlantilla.turno = nuevoTurno;
            }else{
                mesPlantilla.dias.push({dia:dia, turno: nuevoTurno});
            }
        }
        else{
            plantilla.meses.push({
                mes: mes,
                dias: [{dia: dia, turno: nuevoTurno}]
            })
        }

        await plantilla.save();


        //una vez cambiamos los turnos de la plantilla creamos las incidencias si son necesarias y no se cubre el personal

        const config = await Configuracion.findOne();
        const plantillas = await Plantilla.find().populate('usuario');

        const roles = ["Enfermero", "Auxiliar"];
        const turnos = ["M", "N"];

        for (const rol of roles){
            for(const turno of turnos){
                const personalEnTurnoArray = plantillas.filter((p: any) => {
                    const mItem = p.meses.find((mesItem: any) => mesItem.mes === mes);
                    const dItem = mItem?.dias.find((diaItem: any) => diaItem.dia === dia);
                    return p.usuario.rol === rol && dItem?.turno === turno;
                });

                const personalEnTurno = personalEnTurnoArray.length;

                const t = turno === "M" ? "mañana" : "noche";
                const r = rol === "Enfermero" ? "enfermeros" : "auxiliares";

                const necesarios = config.coberturaPlanta[t][r];

                //comprobamos si existe una indicencia previa
                const incidenciaPrevia = await Incidencia.findOne({
                    fecha: fechaAModificar,
                    turno: turno,
                    rolAfectado: rol,
                    tipoIncidencia: "Falta de cobertura en planta",
                    resuelta: false
                });

                if(personalEnTurno < necesarios){
                    if(!incidenciaPrevia){
                        await Incidencia.create({
                            fecha: fechaAModificar,
                            turno: turno,
                            rolAfectado: rol,
                            tipoIncidencia: "Falta de cobertura en planta",
                            mensaje: `Faltan ${rol}s (${turno}): Hay ${personalEnTurno}/${necesarios}.`
                        });
                    }else{
                        //cambiamos el mensaje con el personal restante
                        incidenciaPrevia.mensaje = `Faltan ${rol}s (${turno}): Hay ${personalEnTurno}/${necesarios}.`;
                        await incidenciaPrevia.save();
                    }
                }else if(incidenciaPrevia){ //si habia una incidencia previa y ya actuales => necesarios se elimina
                    incidenciaPrevia.resuelta = true;
                    await incidenciaPrevia.save();
                }

                //Ahora comprobamos si no tiene experiencia:
                const actuales = personalEnTurno;
                // Filtramos veteranos de este grupo específico
                const veteranosDelGrupo = personalEnTurnoArray.filter((p: any) => p.usuario.experiencia === true).length;
                        
                const incExperiencia = await Incidencia.findOne({
                    fecha: fechaAModificar,
                    turno: turno,
                    rolAfectado: rol,
                    tipoIncidencia: "Falta de personal con experiencia",
                    resuelta: false
                });

                if (actuales > 0 && veteranosDelGrupo < 1) {
                    if (!incExperiencia) {
                        await Incidencia.create({
                            fecha: fechaAModificar,
                            turno: turno,
                            rolAfectado: rol,
                            tipoIncidencia: "Falta de personal con experiencia",
                            mensaje: `Riesgo: El equipo de ${rol}s en el turno de ${turno === "M" ? 'Mañana' : 'Noche'} no tiene personal con experiencia.`
                        });
                    }
                } else if (incExperiencia) {
                    incExperiencia.resuelta = true;
                    await incExperiencia.save();
                }
                
            }
        }


        //Ahora hay que comprobar el descanso legal

        const ayer = new Date(fechaAModificar);
        ayer.setDate(ayer.getDate() - 1);
        const m = ayer.getMonth() + 1;
        const d = ayer.getDate();

        const turnoAyer = plantilla.meses.find((mesItem: any) => mesItem.mes === m)?.dias.find((diaItem: any) => diaItem.dia === d)?.turno;
       
       
        
        const msgDescanso = `Descanso ilegal: ${plantilla.usuario.nombre} tiene Mañana tras Noche.`;
        if(nuevoTurno === "M" && turnoAyer==="N"){
            const existeInc = await Incidencia.findOne({mensaje: msgDescanso, resuelta: false});
            if(!existeInc){
                await Incidencia.create({
                    fecha: fechaAModificar,
                    turno: "M",
                    tipoIncidencia: "Falta de descanso legal",
                    rolAfectado: plantilla.usuario.rol,
                    mensaje: msgDescanso
                });
            }
        }else{
            const incAResolver = await Incidencia.findOne({ mensaje: msgDescanso, resuelta: false });
            if (incAResolver) {
                incAResolver.resuelta = true;
                await incAResolver.save();
            }
        }
        /*
        const enfermerosM = config.coberturaPlanta.mañana.enfermeros;
        const enfermerosN = config.coberturaPlanta.noche.enfermeros;
        const auxiliaresM = config.coberturaPlanta.mañana.auxiliares;
        const auxiliaresN = config.coberturaPlanta.noche.auxiliares;


        let enfM = 0;
        let enfN = 0;
        let auxM = 0;
        let auxN = 0;

        const plantillasTotales = await Plantilla.find().populate({path: "usuario", select: "rol"});

        plantillasTotales.forEach(p => {
            const rol = p.usuario.rol;
            const m = p.meses.find((m: any) => m.mes === mes);
            if(m){
                const d = m.dias.find((d: any) => d.dia === dia);
                if(d){
                    if(d.turno === "M"){
                        if(rol === "Enfermero") enfM++;
                        else auxM++;
                    }else if(d.turno === "N"){
                        if(rol === "Enfermero") enfN++;
                        else auxN++;
                    }
                }
            }
        });

        //comprobamos si se cumplen todos los turnos sino sera necesario añadir personal

        if (enfM < enfermerosM) {
            await Incidencia.create({
                fecha: fechaAModificar,
                turno: "M",
                tipoIncidencia: "Falta de cobertura en planta",
                mensaje: `Faltan Enfermeros (Mañana): Hay ${enfM}, pero el mínimo exigido es ${enfermerosM}.`
            });
        }
        if (auxM < auxiliaresM) {
            await Incidencia.create({
                fecha: fechaAModificar,
                turno: "M",
                tipoIncidencia: "Falta de cobertura en planta",
                mensaje: `Faltan Auxiliares (Mañana): Hay ${auxM}, pero el mínimo exigido es ${auxiliaresM}.`
            });
        }

        // --- NOCHE ---
        if (enfN < enfermerosN) {
            await Incidencia.create({
                fecha: fechaAModificar,
                turno: "N",
                tipoIncidencia: "Falta de cobertura en planta",
                mensaje: `Faltan Enfermeros (Noche): Hay ${enfN}, pero el mínimo exigido es ${enfermerosN}.`
            });
        }
        if (auxN < auxiliaresN) {
            await Incidencia.create({
                fecha: fechaAModificar,
                turno: "N",
                tipoIncidencia: "Falta de cobertura en planta",
                mensaje: `Faltan Auxiliares (Noche): Hay ${auxN}, pero el mínimo exigido es ${auxiliaresN}.`
            });
        }

        */
        //una vez creada la incidencia debemos de comprobar si hay alguna q solucionemos

        return NextResponse.json({mensaje: "Turno actualizado"});

    }catch(error){
        console.error("Error actualizando el nuevo turno:", error);
        return NextResponse.json({error: "Fallo en el servidor"}, {status: 500});
    }
}
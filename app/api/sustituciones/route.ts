import { NextResponse } from "next/server";
import { conectarDB } from "@/lib/mongodb";
import Incidencia from "@/models/incidencia";
import Usuario from "@/models/usuario";
import Sustitucion from "@/models/sustitucion";

export async function POST(request: Request) {
    try {
        await conectarDB();
        const body = await request.json();
        const { fecha, turno, sustituido, sustitutoNombre, sustitutoCorreo, incidenciaId } = body;

        const existenciaUsuario = await Usuario.findOne({correo: sustitutoCorreo});
        console.log(existenciaUsuario);
        if(!existenciaUsuario){
            return NextResponse.json({error: "El usuario introducido no existe"}, {status: 404});
        }
        const nuevaSustitucion = await Sustitucion.create({
            fecha,
            turno,
            sustituido,
            sustitutoNombre,
            sustitutoCorreo,
            incidenciaRelacionada: incidenciaId
        });

        if (incidenciaId) {
            await Incidencia.findByIdAndUpdate(incidenciaId, { resuelta: true });
        }

        return NextResponse.json({ mensaje: "Sustitución registrada con éxito", nuevaSustitucion });
    } catch (error) {
        return NextResponse.json({ error: "Error al guardar la sustitución" }, { status: 500 });
    }
}


export async function GET(){
    try{
        await conectarDB();

        const sustituciones = await Sustitucion.find().sort({createdAt: -1});

        return NextResponse.json(sustituciones);
    }catch(error){
        return NextResponse.json({error: "Error al obtener las sustituciones"}, {status: 500});
    }
}
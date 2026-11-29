using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

// Anonymous job, no breakaway. The root process cannot execute before assignment.
public static class DuovraQaJob {
    [StructLayout(LayoutKind.Sequential)] struct BasicLimits {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)] struct ExtendedLimits {
        public BasicLimits BasicLimitInformation;
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
        public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }
    [StructLayout(LayoutKind.Sequential)] struct Accounting {
        public long TotalUserTime, TotalKernelTime, ThisPeriodTotalUserTime, ThisPeriodTotalKernelTime;
        public uint TotalPageFaultCount, TotalProcesses, ActiveProcesses, TotalTerminatedProcesses;
    }
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct Startup {
        public uint cb;
        public string reserved, desktop, title;
        public uint x, y, xSize, ySize, xCount, yCount, fill, flags;
        public ushort show, reserved2;
        public IntPtr reservedPtr, stdin, stdout, stderr;
    }
    [StructLayout(LayoutKind.Sequential)] struct ProcessInfo {
        public IntPtr process, thread;
        public uint pid, tid;
    }
    public sealed class Result {
        public bool assigned { get; set; }
        public bool querySucceeded { get; set; }
        public bool terminationSucceeded { get; set; }
        public uint activeProcesses { get; set; }
        public uint totalProcesses { get; set; }
        public uint rootPid { get; set; }
        public uint childExitCode { get; set; }
        public string error { get; set; }
    }
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref ExtendedLimits info, uint length);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr job, int kind, out Accounting info, uint length, IntPtr returned);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool TerminateJobObject(IntPtr job, uint code);
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern bool CreateProcess(string app, StringBuilder command, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref Startup startup, out ProcessInfo info);
    [DllImport("kernel32.dll", SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll", SetLastError=true)] static extern uint WaitForSingleObject(IntPtr handle, uint millis);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool TerminateProcess(IntPtr process, uint code);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    static void Require(bool ok) { if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error()); }
    static string Quote(string value) {
        // CommandLineToArgvW escaping, including trailing backslashes.
        var b=new StringBuilder("\""); int slashes=0;
        foreach(char c in value) {
            if(c=='\\') { slashes++; continue; }
            if(c=='"') { b.Append('\\',slashes*2+1); b.Append(c); }
            else { b.Append('\\',slashes); b.Append(c); }
            slashes=0;
        }
        b.Append('\\',slashes*2); b.Append('"'); return b.ToString();
    }
    public static Result Run(string executable, string[] args, string cwd, uint timeout) {
        var result=new Result { childExitCode=1 };
        IntPtr job=IntPtr.Zero;
        ProcessInfo pi=new ProcessInfo();
        try {
            job=CreateJobObject(IntPtr.Zero,null);
            Require(job!=IntPtr.Zero);
            var limits=new ExtendedLimits();
            limits.BasicLimitInformation.LimitFlags=0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            Require(SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(typeof(ExtendedLimits))));
            var startup=new Startup { cb=(uint)Marshal.SizeOf(typeof(Startup)) };
            var cmd=new StringBuilder(Quote(executable));
            foreach(string arg in args) cmd.Append(' ').Append(Quote(arg));
            Require(CreateProcess(executable,cmd,IntPtr.Zero,IntPtr.Zero,false,0x4,IntPtr.Zero,cwd,ref startup,out pi));
            result.rootPid=pi.pid;
            Require(AssignProcessToJobObject(job,pi.process));
            result.assigned=true;
            Require(ResumeThread(pi.thread)!=0xffffffff);
            uint wait=WaitForSingleObject(pi.process,timeout);
            if(wait!=0) throw new InvalidOperationException("QA root wait: "+wait);
            uint code;
            Require(GetExitCodeProcess(pi.process,out code));
            result.childExitCode=code;
        } catch(Exception error) { result.error=error.Message; }
        finally {
            if(pi.process!=IntPtr.Zero && !result.assigned) {
                TerminateProcess(pi.process,1); WaitForSingleObject(pi.process,5000);
            }
            if(job!=IntPtr.Zero) {
                result.terminationSucceeded=TerminateJobObject(job,1);
                for(int i=0;i<100;i++) {
                    Accounting sample;
                    result.querySucceeded=QueryInformationJobObject(job,1,out sample,(uint)Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero);
                    if(!result.querySucceeded) break;
                    result.activeProcesses=sample.ActiveProcesses;
                    result.totalProcesses=sample.TotalProcesses;
                    if(sample.ActiveProcesses==0) break;
                    Thread.Sleep(50);
                }
                CloseHandle(job);
            }
            if(pi.thread!=IntPtr.Zero) CloseHandle(pi.thread);
            if(pi.process!=IntPtr.Zero) CloseHandle(pi.process);
        }
        return result;
    }
}
